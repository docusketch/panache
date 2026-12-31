// Gives a Mac a virtual 2560 x 1600 main display at a chosen refresh rate, 120 Hz by default, until it is stopped.
// A Mac satellite's own display stops at 60 Hz. Uses private macOS classes, so a macOS update can break it.
//
//   clang -fobjc-arc -framework Foundation -framework CoreGraphics benchmarks/display.m -o /tmp/display
//   /tmp/display 120
#import <Foundation/Foundation.h>
#import <CoreGraphics/CoreGraphics.h>
@interface CGVirtualDisplayMode : NSObject
- (instancetype)initWithWidth:(unsigned)w height:(unsigned)h refreshRate:(double)r;
@end
@interface CGVirtualDisplaySettings : NSObject
@property unsigned hiDPI; @property(strong) NSArray *modes;
@end
@interface CGVirtualDisplayDescriptor : NSObject
@property(strong) NSString *name; @property unsigned maxPixelsWide, maxPixelsHigh, productID, vendorID, serialNum;
@property CGSize sizeInMillimeters; @property(strong) dispatch_queue_t queue;
@end
@interface CGVirtualDisplay : NSObject
- (instancetype)initWithDescriptor:(CGVirtualDisplayDescriptor *)d;
- (BOOL)applySettings:(CGVirtualDisplaySettings *)s;
@property(readonly) unsigned displayID;
@end
int main(int argc, char **argv) { @autoreleasepool {
  double hz = argc > 1 ? atof(argv[1]) : 120;
  CGDirectDisplayID old = CGMainDisplayID();
  CGVirtualDisplayDescriptor *d = [CGVirtualDisplayDescriptor new];
  d.name = @"Bench"; d.maxPixelsWide = 2560; d.maxPixelsHigh = 1600; d.sizeInMillimeters = CGSizeMake(600, 375);
  d.productID = 0x1234; d.vendorID = 0x3456; d.serialNum = 1; d.queue = dispatch_get_main_queue();
  CGVirtualDisplay *v = [[CGVirtualDisplay alloc] initWithDescriptor:d];
  CGVirtualDisplaySettings *s = [CGVirtualDisplaySettings new];
  s.hiDPI = 0; s.modes = @[[[CGVirtualDisplayMode alloc] initWithWidth:2560 height:1600 refreshRate:hz]];
  printf("apply %d id %u\n", [v applySettings:s], v.displayID);
  sleep(2);
  CGDisplayConfigRef c; CGBeginDisplayConfiguration(&c);
  CGConfigureDisplayOrigin(c, v.displayID, 0, 0); CGConfigureDisplayOrigin(c, old, 2560, 0);
  printf("main %d\n", CGCompleteDisplayConfiguration(c, kCGConfigureForSession));
  sleep(1);
  CGDisplayModeRef m = CGDisplayCopyDisplayMode(v.displayID);
  printf("main is %u, mode %zux%zu %.1f Hz\n", CGMainDisplayID(), CGDisplayModeGetWidth(m), CGDisplayModeGetHeight(m), CGDisplayModeGetRefreshRate(m));
  fflush(stdout);
  dispatch_main();
} }
