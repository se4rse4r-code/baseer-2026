'use strict';
window.BaseerNavigation = {
  describe(prediction, imageWidth, imageHeight = 480) {
    const box = prediction.bbox || prediction;

    const ratioX = box.x / imageWidth;
    let dirX = 'قدامك في النص';
    if (ratioX < 0.35) dirX = 'على شمالك';
    else if (ratioX > 0.65) dirX = 'على يمينك';

    const ratioY = box.y / imageHeight;
    let dirY = '';
    if (ratioY < 0.30) dirY = ' فوق شوية';
    else if (ratioY > 0.70) dirY = ' تحت شوية';

    const maxSide = Math.max(box.width, box.height);
    const maxImageSide = Math.max(imageWidth, imageHeight);
    const isClose = (maxSide / maxImageSide) >= 0.50;

    if (isClose) {
      return `اثبت مكانك! الورقة قريبة جداً ${dirX}${dirY}، مد إيدك وخدها.`;
    }
    return `الورقة ${dirX}${dirY}، قرّب الموبايل شوية.`;
  }
};

