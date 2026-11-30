'use strict';
window.BaseerErrors={
  show(message,error){console.error('[Baseer]',message,error||'');const status=document.getElementById('appStatus');if(status)status.textContent=message;},
  async safe(task,fallbackMessage='حصل خطأ غير متوقع. حاولي مرة تانية.'){try{return await task()}catch(error){this.show(fallbackMessage,error);return null}}
};
window.addEventListener('unhandledrejection',event=>{window.BaseerErrors.show('حصل خطأ في الاتصال أو تنفيذ العملية. حاولي مرة تانية.',event.reason)});
