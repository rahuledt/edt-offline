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
print('patched')
