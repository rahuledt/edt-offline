import sys, pathlib
jni = pathlib.Path(sys.argv[1])
p = jni / 'libuvc/src/stream.c'
s = p.read_text()
old = """    return required->bFormatIndex == actual->bFormatIndex &&
           required->bFrameIndex == actual->bFrameIndex &&
           required->dwMaxPayloadTransferSize >= actual->dwMaxPayloadTransferSize;
}"""
new = """    __android_log_print(ANDROID_LOG_ERROR, "libuvc", "EDT probe: asked fmt %d frame %d interval %u payload %u; camera says fmt %d frame %d interval %u payload %u frame bytes %u",
        required->bFormatIndex, required->bFrameIndex, (unsigned) required->dwFrameInterval, (unsigned) required->dwMaxPayloadTransferSize,
        actual->bFormatIndex, actual->bFrameIndex, (unsigned) actual->dwFrameInterval, (unsigned) actual->dwMaxPayloadTransferSize, (unsigned) actual->dwMaxVideoFrameSize);
    /* EDT: accept the camera's own answer. Some cameras give no maximum payload, and some answer with a different frame. */
    return required->bFormatIndex == actual->bFormatIndex && actual->bFrameIndex != 0 && actual->dwMaxPayloadTransferSize != 0;
}"""
assert old in s, 'stream.c has changed'
s = s.replace(old, new, 1)
s = s.replace('#include "errno.h"', '#include "errno.h"\n#include <android/log.h>', 1)
assert '<android/log.h>' in s
p.write_text(s)
m = jni / 'libuvc/android/jni/Android.mk'
t = m.read_text()
a = 'LOCAL_EXPORT_LDLIBS += -llog\n'
assert a in t
m.write_text(t.replace(a, a + 'LOCAL_LDLIBS += -llog\n'))

# 2) Thermal camera: "raw" frames were being converted to a picture and back, which
#    destroyed the temperature numbers hidden in them. Hand over the camera's own bytes.
p = jni / 'UVCCamera/UVCPreview.cpp'
s = p.read_text()
old = """                    if (LIKELY(!result)) {
                        draw_preview_one(frame, &mPreviewWindow);
                        if (!addCaptureFrame(frame)) {
                            recycle_frame(frame);
                        }
                    } else {
                        recycle_frame(frame);
                    }
                    recycle_frame(frame_yuv);"""
new = """                    if (LIKELY(!result)) {
                        draw_preview_one(frame, &mPreviewWindow);
                        if (mPixelFormat == PIXEL_FORMAT_RAW) {
                            /* EDT: the camera's own bytes, untouched */
                            recycle_frame(frame);
                            size_t want = (size_t) frame_yuv->width * frame_yuv->height * 2;
                            uvc_frame_t *copy = get_frame(want);
                            if (copy) {
                                size_t have = frame_yuv->data_bytes < want ? frame_yuv->data_bytes : want;
                                memset(copy->data, 0, want);
                                memcpy(copy->data, frame_yuv->data, have);
                                copy->width = frame_yuv->width;
                                copy->height = frame_yuv->height;
                                copy->data_bytes = want;
                                if (!addCaptureFrame(copy)) recycle_frame(copy);
                            }
                        } else if (!addCaptureFrame(frame)) {
                            recycle_frame(frame);
                        }
                    } else {
                        recycle_frame(frame);
                    }
                    recycle_frame(frame_yuv);"""
assert s.count(old) == 1, 'UVCPreview.cpp preview loop has changed'
s = s.replace(old, new, 1)
old = "            if (mFrameCallbackFunc) {\n                callback_frame = get_frame(callbackPixelBytes);"
assert s.count(old) == 1, 'UVCPreview.cpp callback has changed'
s = s.replace(old, "            if (mFrameCallbackFunc && !(mPixelFormat == PIXEL_FORMAT_RAW && frameFormatType != UVC_VS_FRAME_MJPEG)) {\n                callback_frame = get_frame(callbackPixelBytes);", 1)
p.write_text(s)

# 3) Trichoscope: it describes its frame rate as a range (min = max = 30 fps) instead of a
#    list. The library's Java side can't read a range, ends up with an empty size list,
#    and then asks for 640x480, which this camera doesn't have. Present the range as a
#    one-entry list so the real sizes are offered and accepted.
p = jni / 'libuvc/src/device.c'
s = p.read_text()
old = """    frame->dwFrameIntervalStep = DW_TO_INT(&block[34]);
  } else {
    frame->intervals = calloc(block[25] + 1, sizeof(frame->intervals[0]));"""
new = """    frame->dwFrameIntervalStep = DW_TO_INT(&block[34]);
    {
      /* EDT: offer the default (or fastest) rate of the range as a one-entry list */
      uint32_t one = frame->dwDefaultFrameInterval ? frame->dwDefaultFrameInterval : frame->dwMinFrameInterval;
      if (one) {
        frame->intervals = calloc(2, sizeof(frame->intervals[0]));
        frame->intervals[0] = one;
        frame->intervals[1] = 0;
        frame->bFrameIntervalType = 1;
      }
    }
  } else {
    frame->intervals = calloc(block[25] + 1, sizeof(frame->intervals[0]));"""
assert s.count(old) == 1, 'device.c frame parser has changed'
p.write_text(s.replace(old, new, 1))
print('patched')
