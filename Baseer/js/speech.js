'use strict';
window.BaseerSpeech = {
  enabled: true,
  isSpeaking: false,
  speechStartedAt: 0,
  lastUtterance: null,

  get busy() {
    if (!this.isSpeaking) return false;
    if (Date.now() - this.speechStartedAt > 6000) {
      this.isSpeaking = false;
      return false;
    }

    if ('speechSynthesis' in window && !window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
      this.isSpeaking = false;
      return false;
    }
    return true;
  },

  speak(text) {
    if (!this.enabled || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ar-EG';
    utterance.rate = 0.9;
    
    utterance.onstart = () => { 
      this.isSpeaking = true; 
      this.speechStartedAt = Date.now();
    };
    utterance.onend = () => { this.isSpeaking = false; };
    utterance.onerror = () => { this.isSpeaking = false; };
    
    this.lastUtterance = utterance;
    window.speechSynthesis.speak(utterance);
  },

  stop() {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      this.isSpeaking = false;
    }
  },

  toggle() {
    this.enabled = !this.enabled;
    if (!this.enabled) this.stop();
    return this.enabled;
  }
};
