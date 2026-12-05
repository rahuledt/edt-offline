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
s = s.replace(old, "            if (mFrameCallbackFunc && mPixelFormat != PIXEL_FORMAT_RAW) {\n                callback_frame = get_frame(callbackPixelBytes);", 1)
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

# 4) Say what happens once video is running: how much data arrives, how many USB packets
#    are bad, how many whole frames come out, and whether the picture decoder accepts them.
p = jni / 'libuvc/src/stream.c'
s = p.read_text()
def once(old, new, what):
    global s
    assert s.count(old) == 1, what + ' has changed'
    s = s.replace(old, new, 1)
once("""void _uvc_swap_buffers(uvc_stream_handle_t *strmh) {
    uint8_t *tmp_buf;
""", """static struct { long transfers, bad_transfers, pkts, bad_pkts, bytes, err_bit, frames, last_frame, last_bad; time_t said; } edt_stat;
static void edt_say(void) {
    time_t now = time(NULL);
    if (now - edt_stat.said < 2) return;
    edt_stat.said = now;
    __android_log_print(ANDROID_LOG_ERROR, "libuvc", "EDT stream: transfers %ld (bad %ld, last status %ld) packets %ld (bad %ld) bytes %ld errbit %ld frames %ld last frame %ld bytes",
        edt_stat.transfers, edt_stat.bad_transfers, edt_stat.last_bad, edt_stat.pkts, edt_stat.bad_pkts, edt_stat.bytes, edt_stat.err_bit, edt_stat.frames, edt_stat.last_frame);
}

void _uvc_swap_buffers(uvc_stream_handle_t *strmh) {
    uint8_t *tmp_buf;
    edt_stat.frames++; edt_stat.last_frame = (long) strmh->got_bytes;
""", 'swap_buffers')
once("""        if (header_info & UVC_STREAM_ERR) {
            UVC_DEBUG("bad packet: error bit set");
            return;
        }
""", """        if (header_info & UVC_STREAM_ERR) {
            UVC_DEBUG("bad packet: error bit set");
            edt_stat.err_bit++;
            return;
        }
""", 'payload error bit')
once("""    int resubmit = 1;

    switch (transfer->status) {
        case LIBUSB_TRANSFER_COMPLETED:
""", """    int resubmit = 1;

    edt_stat.transfers++;
    if (transfer->status != LIBUSB_TRANSFER_COMPLETED) { edt_stat.bad_transfers++; edt_stat.last_bad = transfer->status; }
    edt_say();

    switch (transfer->status) {
        case LIBUSB_TRANSFER_COMPLETED:
""", 'stream callback')
once("""                    if (pkt->status != 0) {
                        UVC_DEBUG("bad packet (isochronous transfer); status: %d", pkt->status);
                        continue;
                    }
""", """                    edt_stat.pkts++;
                    if (pkt->status != 0) {
                        UVC_DEBUG("bad packet (isochronous transfer); status: %d", pkt->status);
                        edt_stat.bad_pkts++; edt_stat.last_bad = 100 + pkt->status;
                        continue;
                    }
                    edt_stat.bytes += pkt->actual_length;
""", 'iso packet loop')
once("""        if (ret != UVC_SUCCESS) {
            UVC_DEBUG("libusb_set_interface_alt_setting failed");
            goto fail;
        }
""", """        __android_log_print(ANDROID_LOG_ERROR, "libuvc", "EDT start: altsetting %d, %zu bytes per packet, %zu packets per transfer, set result %d, frame max %u",
            altsetting->bAlternateSetting, endpoint_bytes_per_packet, packets_per_transfer, (int) ret, (unsigned) ctrl->dwMaxVideoFrameSize);
        memset(&edt_stat, 0, sizeof(edt_stat));
        if (ret != UVC_SUCCESS) {
            UVC_DEBUG("libusb_set_interface_alt_setting failed");
            goto fail;
        }
""", 'alt setting')
once("""        ret = libusb_submit_transfer(strmh->transfers[transfer_id]);
        if (ret != UVC_SUCCESS) {
            UVC_DEBUG("libusb_submit_transfer failed: %d", ret);
""", """        ret = libusb_submit_transfer(strmh->transfers[transfer_id]);
        if (ret != UVC_SUCCESS) {
            __android_log_print(ANDROID_LOG_ERROR, "libuvc", "EDT start: submitting transfer %d failed: %d", transfer_id, (int) ret);
            UVC_DEBUG("libusb_submit_transfer failed: %d", ret);
""", 'submit transfer')
if '#include <time.h>' not in s: s = s.replace('#include <android/log.h>', '#include <android/log.h>\n#include <time.h>', 1)
p.write_text(s)

p = jni / 'UVCCamera/UVCPreview.cpp'
s = p.read_text()
# 5) JPEG cameras (the trichoscope): the library's own decoder rejects this camera's
#    pictures. In "raw" mode skip it and hand the app each JPEG exactly as the camera
#    sent it, with its length in the buffer's last four bytes.
once("""                if (LIKELY(frame_mjpeg)) {
//                    frame = get_frame(frame_mjpeg->width * frame_mjpeg->height * 2);
""", """                if (LIKELY(frame_mjpeg) && mPixelFormat == PIXEL_FORMAT_RAW) {
                    size_t room = callbackPixelBytes;
                    size_t have = frame_mjpeg->data_bytes;
                    { static int edt_n = 0; if (edt_n++ % 60 == 0) LOGE("EDT jpeg: frame %d, %d bytes, room %d", edt_n, (int) have, (int) room); }
                    if (room > 8 && have > 4 && have <= room - 4) {
                        uvc_frame_t *copy = get_frame(room);
                        if (copy) {
                            uint8_t *d = (uint8_t *) copy->data;
                            memcpy(d, frame_mjpeg->data, have);
                            d[room - 4] = (uint8_t) (have & 0xff);
                            d[room - 3] = (uint8_t) ((have >> 8) & 0xff);
                            d[room - 2] = (uint8_t) ((have >> 16) & 0xff);
                            d[room - 1] = (uint8_t) ((have >> 24) & 0xff);
                            copy->width = frame_mjpeg->width;
                            copy->height = frame_mjpeg->height;
                            copy->data_bytes = room;
                            if (!addCaptureFrame(copy)) recycle_frame(copy);
                        }
                    }
                    recycle_frame(frame_mjpeg);
                } else if (LIKELY(frame_mjpeg)) {
//                    frame = get_frame(frame_mjpeg->width * frame_mjpeg->height * 2);
""", 'mjpeg loop')
p.write_text(s)
print('patched')
