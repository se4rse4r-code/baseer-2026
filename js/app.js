'use strict';

const $ = id => document.getElementById(id);

let activeScan = false;
let expectedChange = null;
let recognition = null;
let autoScanTimer = null;
let currentScanMode = null;
let sharedAudioCtx = null;

const BaseerFeedback = {
  vibrate(pattern) {
    if ('vibrate' in navigator) navigator.vibrate(pattern);
  },
  beep(freq = 800, duration = 200, type = 'sine') {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
      if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume();

      const osc = sharedAudioCtx.createOscillator();
      const gain = sharedAudioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, sharedAudioCtx.currentTime);
      gain.gain.setValueAtTime(0.2, sharedAudioCtx.currentTime);
      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      osc.start();
      osc.stop(sharedAudioCtx.currentTime + duration / 1000);
    } catch {
    }
  },
  success() {
    BaseerFeedback.vibrate(150);
    BaseerFeedback.beep(880, 150, 'sine');
  },
  sameNoteWarning() {
    BaseerFeedback.vibrate([80, 60, 80]);
  },
  errorAlert() {
    BaseerFeedback.vibrate([300, 100, 300]);
    BaseerFeedback.beep(350, 350, 'sawtooth');
  },
  foundTarget(isClose) {
    if (isClose) {
      BaseerFeedback.vibrate([200, 100, 400]);
      BaseerFeedback.beep(1100, 350, 'triangle');
    } else {
      BaseerFeedback.vibrate(120);
      BaseerFeedback.beep(750, 180, 'sine');
    }
  }
};

function notifyUser(message, forceSpeak = false) {
  BaseerA11y.announce(message);
  if (BaseerSpeech.enabled || forceSpeak) {
    BaseerSpeech.speak(message);
  }
}

function stopAutoScan() {
  currentScanMode = null;
  if (autoScanTimer) {
    clearTimeout(autoScanTimer);
    autoScanTimer = null;
  }
}

function stopAllCameras() {
  stopAutoScan();
  BaseerTracking.reset();
  ['cameraVideo', 'changeVideo', 'findVideo'].forEach(id => BaseerCamera.stop(id));
  ['toggleCameraBtn', 'toggleChangeCameraBtn', 'toggleFindCameraBtn'].forEach(btnId => {
    const btn = $(btnId);
    if (btn) btn.textContent = 'تشغيل الكاميرا';
  });
}

async function startCam(videoId, toggleBtnId) {
  stopAllCameras();
  await BaseerCamera.start(videoId);
  const btn = $(toggleBtnId);
  if (btn) btn.textContent = 'إيقاف الكاميرا';
}



function showView(id) {
  stopAllCameras();

  document.querySelectorAll('.view').forEach(view => {
    const isTarget = view.id === id;
    view.hidden = !isTarget;
    view.classList.toggle('active', isTarget);
  });

  const view = $(id);
  if (view) window.BaseerA11y.focusHeading(view);

  if (id === 'moneyView') {
    notifyUser('شاشة احسب فلوسي. الكاميرا شغالة، اعرض الورقة الأولى.');
    BaseerErrors.safe(async () => {
      await startCam('cameraVideo', 'toggleCameraBtn');
      startAutoScan('money');
    }, 'مش قادرين نشغل الكاميرا تلقائياً.');
  } else if (id === 'findView') {
    notifyUser('شاشة دور على فلوسي. حرّك الموبايل ببطء، وأول ما تسمع صفارة اثبت.');
    BaseerErrors.safe(async () => {
      await startCam('findVideo', 'toggleFindCameraBtn');
      startAutoScan('find');
    }, 'مش قادرين نشغل الكاميرا تلقائياً.');
  } else if (id === 'homeView') {
    notifyUser('الشاشة الرئيسية. اختار احسب فلوسي، أو دور على فلوسي.');
  }
}

function bindCameraToggle(btnId, videoId, mode, startMsg, stopMsg) {
  $(btnId)?.addEventListener('click', () => {
    if (BaseerCamera.streams.has(videoId)) {
      stopAutoScan();
      BaseerCamera.stop(videoId);
      if ($(btnId)) $(btnId).textContent = 'تشغيل الكاميرا';
      notifyUser(stopMsg);
    } else {
      BaseerErrors.safe(async () => {
        await startCam(videoId, btnId);
        startAutoScan(mode);
        notifyUser(startMsg);
      }, 'فشل تشغيل الكاميرا.');
    }
  });
}


function startAutoScan(mode) {
  stopAutoScan();
  currentScanMode = mode;

  const loop = async () => {
    if (currentScanMode !== mode) return;

    if (!activeScan) {
      if (mode === 'money' && !$('moneyView')?.hidden) {
        await runMoneyScan(true);
      } else if (mode === 'change' && !$('checkoutView')?.hidden && !$('expectedChangeArea')?.hidden) {
        await runChangeScan(true);
      } else if (mode === 'find' && !$('findView')?.hidden) {
        await runFindScan(true);
      }
    }

    if (currentScanMode === mode) {
      autoScanTimer = setTimeout(loop, 1200); // تم التعديل من 4000 إلى 1200
    }
  };

  autoScanTimer = setTimeout(loop, 300);
}


let consecutiveNetErrors = 0; 

async function detectRawPrediction(videoId, canvasId) {
  const video = $(videoId);
  if (!video || !video.srcObject || video.readyState < 2 || !video.videoWidth) {
    return null;
  }

  const blob = await BaseerCamera.capture(videoId, canvasId);
  if (!blob) return null;

  let result;
  try {
    result = await BaseerRoboflow.detect(blob);
    consecutiveNetErrors = 0; 
  } catch (err) {
    consecutiveNetErrors++;

    if (consecutiveNetErrors === 3) {
      BaseerFeedback.errorAlert();
      notifyUser('تنبيه! مفيش اتصال بالإنترنت أو السيرفر مش بيرد، مش قادرين نفحص الفلوس.', true);
    }
    throw err;
  }

  const predictions = (result?.predictions || [])
    .filter(item => {
      const conf = item.confidence ?? 0;
      const label = String(item.class || item.label || '').trim();
      const w = item.width || 0;
      const h = item.height || 0;
      if (!w || !h) return false;

      if (label === '1' || label === '0.5') {
        return conf >= 0.88;
      }

      return conf >= 0.75;
    })
    .sort((a, b) => (b.confidence || 0) - (a.confidence || 0));

  return predictions.length > 0 ? predictions[0] : null;
}


async function runMoneyScan(isAuto = false) {
  if (activeScan) return;
  activeScan = true;
  if ($('scanMoney')) $('scanMoney').disabled = true;

  try {
    const prediction = await detectRawPrediction('cameraVideo', 'captureCanvas');

    if (!prediction) {
      BaseerTracking.rearmIfGone(false);
      if (!isAuto) notifyUser('مش شايف ورقة نقدية واضحة.');
      return;
    }

    const readyToCount = isAuto ? BaseerTracking.observe(prediction) : true;
    if (!readyToCount) {
      if (!BaseerTracking.armed && !BaseerSpeech.busy) {
        BaseerFeedback.sameNoteWarning();
      }
      return;
    }

    const added = BaseerMoney.add(prediction, 'wallet');
    if (!added.ok) return;

    BaseerTracking.markCounted();
    BaseerFeedback.success();

    if ($('lastNote')) $('lastNote').textContent = BaseerMoney.format(added.value);
    if ($('moneyTotal')) $('moneyTotal').textContent = BaseerMoney.format(added.total);
    if ($('noteCount')) $('noteCount').textContent = String(added.count);

    notifyUser(`اتسجلت ${BaseerMoney.format(added.value)}. الإجمالي ${BaseerMoney.format(added.total)}. أبعد الورقة.`);
  } catch (error) {
    if (!isAuto) BaseerErrors.show('فشل فحص الورقة.', error);
  } finally {
    activeScan = false;
    if ($('scanMoney')) $('scanMoney').disabled = false;
  }
}

function undoLastWalletNote() {
  const res = BaseerMoney.undo('wallet');
  if (!res) {
    notifyUser('مفيش أوراق متسجلة عشان أمسحها.');
    return;
  }
  BaseerTracking.reset();
  BaseerFeedback.vibrate(100);
  if ($('lastNote')) $('lastNote').textContent = res.count > 0 ? 'تم التراجع' : 'لم يتم الفحص بعد';
  if ($('moneyTotal')) $('moneyTotal').textContent = BaseerMoney.format(res.total);
  if ($('noteCount')) $('noteCount').textContent = String(res.count);
  notifyUser(`تم مسح ${BaseerMoney.format(res.removed)}. الإجمالي الآن ${BaseerMoney.format(res.total)}.`);
}

function goToCheckout() {
  if (BaseerMoney.count === 0) {
    notifyUser('لسه ما سجلتش أي ورقة. اعرض ورقة واحدة على الكاميرا الأول.');
    return;
  }

  if ($('checkoutTotal')) $('checkoutTotal').textContent = BaseerMoney.format(BaseerMoney.total);
  if ($('expectedChangeArea')) $('expectedChangeArea').hidden = true;
  if ($('heardPrice')) $('heardPrice').textContent = 'لسه ما استقبلتش السعر.';
  if ($('priceFallback')) $('priceFallback').value = '';
  expectedChange = null;

  showView('checkoutView');
  notifyUser(`إجمالي فلوسك ${BaseerMoney.format(BaseerMoney.total)}. عايز تشتري حاجات بكام؟ اضغط الزرار الكبير فوق وقول السعر.`);
}

function parseSpokenNumber(text) {
  const normalized = String(text)
    .toLowerCase()
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/,/g, '.')
    .replace(/أ|إ|آ/g, 'ا')
    .replace(/ة/g, 'ه');

  const direct = normalized.match(/\d+(?:\.\d+)?/);
  if (direct) return Number(direct);

  const words = {
    'ربع': 0.25, 'نص': 0.5, 'نصف': 0.5,
    'واحد': 1, 'اتنين': 2, 'اثنين': 2, 'جنيهين': 2,
    'تلاته': 3, 'ثلاثه': 3, 'اربعه': 4, 'خمسه': 5,
    'سته': 6, 'سبعه': 7, 'تمانيه': 8, 'ثمانيه': 8, 'تسعه': 9,
    'عشره': 10, 'حداشر': 11, 'اتناشر': 12, 'تلتاشر': 13,
    'اربعتاشر': 14, 'خمستاشر': 15, 'ستاشر': 16,
    'سبعتاشر': 17, 'تمنتاشر': 18, 'تسعتاشر': 19,
    'عشرين': 20, 'تلاتين': 30, 'ثلاثين': 30, 'اربعين': 40,
    'خمسين': 50, 'ستين': 60, 'سبعين': 70, 'تمانين': 80, 'ثمانين': 80, 'تسعين': 90,
    'ميه': 100, 'مائه': 100, 'ميت': 100,
    'ميتين': 200, 'مائتين': 200, 'تلتميه': 300, 'ربعميه': 400,
    'خمسميه': 500, 'ستميه': 600, 'سبعميه': 700, 'تمنميه': 800, 'تسعميه': 900,
        'الف': 1000, 'الفين': 2000
  };

  const rawTokens = normalized
    .replace(/[^\u0600-\u06FF\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(w => (w.startsWith('و') && w.length > 2 ? w.slice(1) : w));

  const hasOtherNumbers = rawTokens.some(w => Object.prototype.hasOwnProperty.call(words, w));
  const tokens = hasOtherNumbers ? rawTokens.filter(w => !['جنيه', 'جنيهات', 'قرش'].includes(w)) : rawTokens;
  words['جنيه'] = 1;

  let total = 0;
  let found = false;
  for (const token of tokens) {
    if (Object.prototype.hasOwnProperty.call(words, token)) {
      total += words[token];
      found = true;
    }
  }
  return found ? Number(total.toFixed(2)) : null;
}

function acceptPurchasePrice(price) {
  if (!Number.isFinite(price) || price < 0) {
    BaseerFeedback.errorAlert();
    const msg = 'ما قدرتش أفهم السعر. قول السعر بوضوح.';
    if ($('heardPrice')) $('heardPrice').textContent = msg;
    notifyUser(msg);
    return;
  }

  if (price > BaseerMoney.total) {
    BaseerFeedback.errorAlert();
    const shortage = Number((price - BaseerMoney.total).toFixed(2));
    const msg = `سعر المشتريات ${BaseerMoney.format(price)}، لكن معاك ${BaseerMoney.format(BaseerMoney.total)}. ناقصك ${BaseerMoney.format(shortage)}.`;
    if ($('heardPrice')) $('heardPrice').textContent = msg;
    notifyUser(msg);
    return;
  }

  expectedChange = Number((BaseerMoney.total - price).toFixed(2));
  if ($('heardPrice')) $('heardPrice').textContent = `سعر المشتريات: ${BaseerMoney.format(price)}.`;
  if ($('expectedChange')) $('expectedChange').textContent = `المفروض يرجع لك: ${BaseerMoney.format(expectedChange)}.`;
  if ($('expectedChangeArea')) $('expectedChangeArea').hidden = false;

  BaseerMoney.resetReceived();
  BaseerTracking.reset();
  updateReceivedDisplay();

  if (expectedChange === 0) {
    notifyUser(`سعر المشتريات ${BaseerMoney.format(price)}، نفس المبلغ اللي معاك بالظبط، مفيش باقي.`);
    return;
  }

  notifyUser(`سعر المشتريات ${BaseerMoney.format(price)}. المفروض يرجع لك ${BaseerMoney.format(expectedChange)}. اعرض أوراق الباقي على الكاميرا.`);

  BaseerErrors.safe(async () => {
    await startCam('changeVideo', 'toggleChangeCameraBtn');
    startAutoScan('change');
  }, 'مش قادرين نشغل كاميرا الباقي.');
}

function updateReceivedDisplay() {
  if ($('receivedTotal')) $('receivedTotal').textContent = BaseerMoney.format(BaseerMoney.receivedTotal);
  if ($('receivedCount')) $('receivedCount').textContent = String(BaseerMoney.receivedCount);
}

async function runChangeScan(isAuto = false) {
  if (activeScan) return;
  activeScan = true;
  if ($('scanChange')) $('scanChange').disabled = true;

  try {
    const prediction = await detectRawPrediction('changeVideo', 'changeCanvas');
    if (!prediction) {
      BaseerTracking.rearmIfGone(false);
      if (!isAuto && $('changeCheckResult')) $('changeCheckResult').textContent = 'مش شايف ورقة واضحة.';
      return;
    }

    const readyToCount = isAuto ? BaseerTracking.observe(prediction) : true;
    if (!readyToCount) {
      if (!BaseerTracking.armed && !BaseerSpeech.busy) {
        BaseerFeedback.sameNoteWarning();
      }
      return;
    }

    const added = BaseerMoney.add(prediction, 'received');
    if (!added.ok) return;

    BaseerTracking.markCounted();
    BaseerFeedback.success();
    updateReceivedDisplay();

    const msg = `اتسجلت ورقة باقي ${BaseerMoney.format(added.value)}. مجموع الباقي ${BaseerMoney.format(added.total)}. قول قارن لما تخلص.`;
    if ($('changeCheckResult')) $('changeCheckResult').textContent = msg;
    notifyUser(msg);
  } catch (error) {
    if (!isAuto) BaseerErrors.show('فشل فحص ورقة الباقي.', error);
  } finally {
    activeScan = false;
    if ($('scanChange')) $('scanChange').disabled = false;
  }
}

function undoLastReceivedNote() {
  const res = BaseerMoney.undo('received');
  if (!res) {
    notifyUser('مفيش أوراق باقي متسجلة عشان أمسحها.');
    return;
  }
  BaseerTracking.reset();
  BaseerFeedback.vibrate(100);
  updateReceivedDisplay();
  notifyUser(`تم مسح ${BaseerMoney.format(res.removed)} من الباقي. مجموع الباقي الآن ${BaseerMoney.format(res.total)}.`);
}

function compareChangeResult() {
  if (expectedChange === null) return;
  stopAutoScan();

  const difference = Number((BaseerMoney.receivedTotal - expectedChange).toFixed(2));
  let message;

  if (Math.abs(difference) < 0.005) {
    BaseerFeedback.success();
    message = `تمام، الباقي اللي استلمته ${BaseerMoney.format(BaseerMoney.receivedTotal)} ومطابق للمفروض.`;
  } else if (difference > 0) {
    BaseerFeedback.errorAlert();
    message = `تنبيه! استلمت زيادة ${BaseerMoney.format(difference)} عن الباقي المفروض.`;
  } else {
    BaseerFeedback.errorAlert();
    message = `خد بالك الباقي ناقص! استلمت أقل بمقدار ${BaseerMoney.format(Math.abs(difference))} عن المفروض.`;
  }

  if ($('changeCheckResult')) $('changeCheckResult').textContent = message;
  notifyUser(message);
}


let lastFindSpeechAt = 0;
let lastFindMsg = '';
let findEmptyStartTime = null; 
const FIND_TIMEOUT_MS = 45000; 

async function runFindScan(isAuto = false) {
  if (activeScan) return;
  activeScan = true;
  if ($('scanFind')) $('scanFind').disabled = true;

  try {
    const prediction = await detectRawPrediction('findVideo', 'findCanvas');
    
    if (!prediction) {
      lastFindMsg = '';
      if (!isAuto) {
        notifyUser('مش شايف ورقة نقدية بوضوح. حرّك الكاميرا ببطء.');
        return;
      }

      if (!findEmptyStartTime) {
        findEmptyStartTime = Date.now();
      } else if (Date.now() - findEmptyStartTime >= FIND_TIMEOUT_MS) {

        stopAutoScan();
        BaseerCamera.stop('findVideo');
        if ($('toggleFindCameraBtn')) $('toggleFindCameraBtn').textContent = 'تشغيل الكاميرا';
        findEmptyStartTime = null;
        
        const timeoutMsg = 'تم إيقاف البحث مؤقتاً لتوفير البطارية، اضغط تشغيل الكاميرا لإعادة البحث.';
        if ($('findResult')) $('findResult').textContent = timeoutMsg;
        notifyUser(timeoutMsg, true);
      }
      return;
    }

    findEmptyStartTime = null;

    const canvasWidth = $('findCanvas')?.width || 640;
    const canvasHeight = $('findCanvas')?.height || 480;
    const isClose = (Math.max(prediction.width, prediction.height) / Math.max(canvasWidth, canvasHeight)) >= 0.50;
    const fullMsg = BaseerNavigation.describe(prediction, canvasWidth, canvasHeight);

    if ($('findResult')) $('findResult').textContent = fullMsg;

    const now = Date.now();
    if (!isAuto || fullMsg !== lastFindMsg || (now - lastFindSpeechAt) > 5000) {
      if (!BaseerSpeech.busy) {
        BaseerFeedback.foundTarget(isClose);
        notifyUser(fullMsg);
        lastFindMsg = fullMsg;
        lastFindSpeechAt = now;
      }
    }
  } catch (error) {
    if (!isAuto) BaseerErrors.show('فشل البحث.', error);
  } finally {
    activeScan = false;
    if ($('scanFind')) $('scanFind').disabled = false;
  }
}

function startGlobalVoiceCommand() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    notifyUser('المتصفح مش بيدعم الميكروفون.');
    return;
  }

  BaseerSpeech.stop();
  BaseerFeedback.vibrate(80);
  if (recognition) recognition.abort();

  recognition = new SpeechRecognition();
  recognition.lang = 'ar-EG';
  recognition.continuous = false;
  recognition.interimResults = false;

  const voiceBtn = $('globalVoiceBtn');
  if (voiceBtn) voiceBtn.textContent = '👂 بسمعك دلوقتي... اتكلم';

  recognition.onresult = event => {
    const spoken = (event.results?.[0]?.[0]?.transcript || event.results?.transcript || '').trim();
    if (voiceBtn) voiceBtn.textContent = `سمعتك: "${spoken}"`;

    const clean = spoken.replace(/أ|إ|آ/g, 'ا').replace(/ة/g, 'ه');

    if (clean.includes('امسح') || clean.includes('تراجع') || clean.includes('غلط')) {
      if (!$('checkoutView')?.hidden && !$('expectedChangeArea')?.hidden) {
        undoLastReceivedNote();
      } else {
        undoLastWalletNote();
      }
      return;
    }
    if (clean.includes('صفر')) {
      $('resetMoney')?.click();
      return;
    }

    if (clean.includes('دور') || clean.includes('ابحث') || clean.includes('ضاعت') || clean.includes('وقعت')) {
      showView('findView');
      return;
    }
    if (clean.includes('رجوع') || clean.includes('الرئيسيه')) {
      showView('homeView');
      return;
    }
    if (clean.includes('احسب') || clean.includes('فلوس')) {
      showView('moneyView');
      return;
    }
    if (clean.includes('قارن') || clean.includes('راجع') || clean.includes('تمام')) {
      compareChangeResult();
      return;
    }

    const price = parseSpokenNumber(spoken);
    const inCheckout = !$('checkoutView')?.hidden;
    if (price !== null && (inCheckout || clean.includes('حساب') || clean.includes('سعر') || clean.includes('خلصت') || clean.includes('بكام'))) {
      if (!inCheckout) goToCheckout();
      acceptPurchasePrice(price);
      return;
    }

    if (clean.includes('خلصت') || clean.includes('الحساب') || clean.includes('مشتريات')) {
      goToCheckout();
      return;
    }

    BaseerFeedback.errorAlert();
    notifyUser(`سمعتك بتقول ${spoken}، بس مش فاهم الأمر. قول احسب فلوسي، أو خلصت، أو السعر.`);
  };

  recognition.onerror = () => {
    notifyUser('ما سمعتكش كويس. اضغط الزرار وحاول تاني.');
  };

  recognition.onend = () => {
    if (voiceBtn) voiceBtn.textContent = '🎙️ اضغط وقول طلبك (احسب فلوسي / خلصت / السعر)';
  };

  recognition.start();
}

document.querySelectorAll('[data-view]').forEach(btn => {
  btn.addEventListener('click', () => showView(btn.dataset.view));
});

document.querySelectorAll('[data-home]').forEach(btn => {
  btn.addEventListener('click', () => showView('homeView'));
});

$('helpButton')?.addEventListener('click', () => {
  notifyUser('اضغط على الزرار الكبير في منتصف الشاشة وقول بصوتك: احسب فلوسي، أو خلصت، أو امسح آخر ورقة، أو دور على فلوسي.');
});

$('toggleSpeech')?.addEventListener('click', () => {
  const isOn = BaseerSpeech.toggle();
  const btn = $('toggleSpeech');
  if (btn) {
    btn.textContent = isOn ? '🔊 نطق التطبيق' : '📱 وضع قارئ الشاشة';
    btn.setAttribute('aria-pressed', String(isOn));
  }
  const msg = isOn ? 'تم تشغيل نطق التطبيق.' : 'تم التحويل لوضع قارئ الشاشة.';
  BaseerA11y.announce(msg);
  if (isOn) BaseerSpeech.speak(msg);
});

$('undoMoney')?.addEventListener('click', undoLastWalletNote);
$('scanMoney')?.addEventListener('click', () => runMoneyScan(false));
bindCameraToggle('toggleCameraBtn', 'cameraVideo', 'money', 'تم تشغيل الكاميرا.', 'تم إيقاف الكاميرا مؤقتاً.');

$('resetMoney')?.addEventListener('click', () => {
  BaseerMoney.reset();
  BaseerTracking.reset();
  if ($('lastNote')) $('lastNote').textContent = 'لم يتم الفحص بعد';
  if ($('moneyTotal')) $('moneyTotal').textContent = '0 جنيه';
  if ($('noteCount')) $('noteCount').textContent = '0';
  notifyUser('تم تصفير عداد الفلوس.');
});

$('finishMoney')?.addEventListener('click', goToCheckout);
$('undoReceived')?.addEventListener('click', undoLastReceivedNote);
$('scanChange')?.addEventListener('click', () => runChangeScan(false));
bindCameraToggle('toggleChangeCameraBtn', 'changeVideo', 'change', 'تم تشغيل كاميرا الباقي.', 'تم إيقاف كاميرا الباقي.');

$('resetReceived')?.addEventListener('click', () => {
  BaseerMoney.resetReceived();
  BaseerTracking.reset();
  updateReceivedDisplay();
  if ($('changeCheckResult')) $('changeCheckResult').textContent = 'اتصفّر عدّ الباقي.';
  notifyUser('اتصفّر عدّ الباقي.');
});

$('finishChangeCheck')?.addEventListener('click', compareChangeResult);

$('confirmPriceFallback')?.addEventListener('click', () => {
  const rawVal = $('priceFallback')?.value;
  const value = Number(rawVal);
  if (!rawVal || !Number.isFinite(value) || value < 0) {
    notifyUser('أدخل سعر صحيح.');
    return;
  }
  acceptPurchasePrice(value);
});

$('scanFind')?.addEventListener('click', () => runFindScan(false));
bindCameraToggle('toggleFindCameraBtn', 'findVideo', 'find', 'تم تشغيل كاميرا البحث.', 'تم إيقاف كاميرا البحث.');

$('globalVoiceBtn')?.addEventListener('click', startGlobalVoiceCommand);

window.addEventListener('pagehide', () => {
  stopAllCameras();
  if (recognition) recognition.abort();
  BaseerSpeech.stop();
});
