#import <AVFoundation/AVFoundation.h>

// The Rust recorder mutex serializes start and stop, and owns the private temp directory.
static AVAudioRecorder *recorder;

int ditto_mic_permission(void) {
    @autoreleasepool {
        AVAuthorizationStatus status = [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio];
        if (status != AVAuthorizationStatusNotDetermined) return status == AVAuthorizationStatusAuthorized;
        dispatch_semaphore_t result = dispatch_semaphore_create(0);
        __block BOOL ok = NO;
        [AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL allowed) {
            ok = allowed; dispatch_semaphore_signal(result);
        }];
        dispatch_semaphore_wait(result, DISPATCH_TIME_FOREVER);
        return ok;
    }
}
char *ditto_record(const char *path) {
    @autoreleasepool {
        NSError *error = nil;
        NSDictionary *settings = @{ AVFormatIDKey:@(kAudioFormatLinearPCM), AVSampleRateKey:@16000,
                                    AVNumberOfChannelsKey:@1, AVLinearPCMBitDepthKey:@16,
                                    AVLinearPCMIsFloatKey:@NO, AVLinearPCMIsBigEndianKey:@NO };
        recorder = [[AVAudioRecorder alloc] initWithURL:[NSURL fileURLWithPath:@(path)] settings:settings error:&error];
        if (!recorder || ![recorder recordForDuration:120]) {
            recorder = nil;
            return strdup((error.localizedDescription ?: @"Could not start the microphone. Check your input device.").UTF8String);
        }
        return NULL;
    }
}
void ditto_stop_recording(void) {
    @autoreleasepool { [recorder stop]; recorder = nil; }
}
