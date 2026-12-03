'use strict';
window.BaseerCamera={streams:new Map(),

async start(videoId) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('المتصفح لا يدعم تشغيل الكاميرا أو الصفحة ليست على HTTPS أو localhost.');
  }

  const video = document.getElementById(videoId);
  if (!video) {
    throw new Error(`عنصر الفيديو غير موجود: ${videoId}`);
  }
  this.stop(videoId);
  let stream;
  try {

    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      }
    });
  } catch (err) {

    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: true
    });
  }



  
   // تشغيل الفلاش تلقائياً إذا كان مدعوماً في كاميرا الهاتف
  try {
    const videoTrack = stream.getVideoTracks()[0];
    const capabilities = videoTrack.getCapabilities();
    if (capabilities.torch) {
      await videoTrack.applyConstraints({
        advanced: [{ torch: true }]
      });
    }
  } catch (e) {
    console.log('الفلاش غير مدعوم على هذا الجهاز');
  }





  
  video.srcObject = stream;
  await video.play();
  this.streams.set(videoId, stream);
  return video;
},

 stop(videoId){
    const stream=this.streams.get(videoId);
    if(stream)stream.getTracks().forEach(track=>track.stop());
    this.streams.delete(videoId);
    const video=document.getElementById(videoId);
    if(video)video.srcObject=null
},
capture(videoId, canvasId) {
  const video = document.getElementById(videoId),
        canvas = document.getElementById(canvasId);
  if (!canvas) throw new Error(`عنصر الكانفاس غير موجود: ${canvasId}`);
  if (!video?.videoWidth) throw new Error('استني لحد ما صورة الكاميرا تظهر.');

  const scale = Math.min(1, 640 / video.videoWidth);
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
}
}

