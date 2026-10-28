import { WAKE_LOCK_MP4, WAKE_LOCK_WEBM } from './mediaConstants';

/**
 * ScreenWakeLockManager
 * 综合利用「HTML5视频后台无声循环播放」（参考手机播放视频时自动常亮防熄屏的原理）
 * 以及现代浏览器原生的「Screen Wake Lock API」双重保活机制，
 * 彻底防止用户在手机浏览器、微信/QQ内置浏览器、Safari、Chrome 等环境下进行耗时任务（如正文转章纲）时系统自动熄屏或锁屏暂停。
 */
class ScreenWakeLockManager {
  private nativeWakeLock: any = null;
  private videoElement: HTMLVideoElement | null = null;
  private isActiveState = false;
  private isReacquiring = false;

  constructor() {
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      // 当用户切到其他应用再切回当前页面时，重新激活防熄屏与视频常亮
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.isActiveState) {
          this.reacquire();
        }
      });
      window.addEventListener('focus', () => {
        if (this.isActiveState) {
          this.reacquire();
        }
      });
    }
  }

  /**
   * 启动防熄屏/防锁屏（必须在用户点击等交互手势或任务开始时调用）
   */
  public async enable(): Promise<boolean> {
    this.isActiveState = true;
    let nativeSuccess = false;
    let videoSuccess = false;

    // 1. 原生 Screen Wake Lock API
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      try {
        this.nativeWakeLock = await (navigator as any).wakeLock.request('screen');
        this.nativeWakeLock.addEventListener('release', () => {
          this.nativeWakeLock = null;
        });
        nativeSuccess = true;
      } catch (err) {
        // 部分环境（如未聚焦或不支持）可能会报错，安全降级
        console.warn('[ScreenWakeLock] Native wakeLock request error (will fallback to video):', err);
      }
    }

    // 2. 视频保活防熄屏机制（模拟手机播放视频常亮原理）
    try {
      if (!this.videoElement && typeof document !== 'undefined') {
        const video = document.createElement('video');
        video.setAttribute('playsinline', '');
        video.setAttribute('webkit-playsinline', '');
        video.setAttribute('x5-playsinline', ''); // 兼容微信与X5内核
        video.setAttribute('x5-video-player-type', 'h5');
        video.muted = true;
        video.loop = true;
        video.preload = 'auto';
        video.style.position = 'fixed';
        video.style.top = '-9999px';
        video.style.left = '-9999px';
        video.style.width = '1px';
        video.style.height = '1px';
        video.style.opacity = '0.001';
        video.style.pointerEvents = 'none';
        video.style.zIndex = '-9999';

        const mp4Src = document.createElement('source');
        mp4Src.src = WAKE_LOCK_MP4;
        mp4Src.type = 'video/mp4';
        video.appendChild(mp4Src);

        const webmSrc = document.createElement('source');
        webmSrc.src = WAKE_LOCK_WEBM;
        webmSrc.type = 'video/webm';
        video.appendChild(webmSrc);

        document.body.appendChild(video);
        this.videoElement = video;
      }

      if (this.videoElement) {
        const playPromise = this.videoElement.play();
        if (playPromise !== undefined) {
          await playPromise.catch((err) => {
            console.warn('[ScreenWakeLock] Video playback failed:', err);
          });
        }
        videoSuccess = !this.videoElement.paused;
      }
    } catch (err) {
      console.warn('[ScreenWakeLock] Video keep-awake setup failed:', err);
    }

    return nativeSuccess || videoSuccess;
  }

  /**
   * 恢复连接
   */
  private async reacquire() {
    if (!this.isActiveState || this.isReacquiring) return;
    this.isReacquiring = true;
    try {
      if (typeof navigator !== 'undefined' && 'wakeLock' in navigator && !this.nativeWakeLock) {
        this.nativeWakeLock = await (navigator as any).wakeLock.request('screen').catch(() => null);
      }
      if (this.videoElement && this.videoElement.paused) {
        this.videoElement.play().catch(() => {});
      }
    } catch (e) {
      // 忽略恢复异常
    } finally {
      this.isReacquiring = false;
    }
  }

  /**
   * 释放防熄屏保护（任务完成、暂停或用户关闭防熄屏设置时调用）
   */
  public disable(): void {
    this.isActiveState = false;

    // 释放原生唤醒锁
    if (this.nativeWakeLock) {
      try {
        this.nativeWakeLock.release().catch(() => {});
      } catch (e) {}
      this.nativeWakeLock = null;
    }

    // 暂停并销毁视频保活元素
    if (this.videoElement) {
      try {
        this.videoElement.pause();
        if (this.videoElement.parentNode) {
          this.videoElement.parentNode.removeChild(this.videoElement);
        }
      } catch (e) {}
      this.videoElement = null;
    }
  }

  /**
   * 当前是否处于防熄屏保护状态
   */
  public isEnabled(): boolean {
    return this.isActiveState;
  }
}

export const screenWakeLockManager = new ScreenWakeLockManager();
