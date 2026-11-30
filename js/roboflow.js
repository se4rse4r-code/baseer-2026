'use strict';
window.BaseerRoboflow={
  endpoint:'/api/infer',
  async detect(imageBlob){
    const form=new FormData();form.append('image',imageBlob,'capture.jpg');
    const response=await fetch(this.endpoint,{method:'POST',body:form});
    if(!response.ok){
      let detail='';
      try{
        detail=(await response.json()).error||''
      }
      catch{

      }
      throw new Error(detail||`فشل الاتصال بالموديل (${response.status})`

      )
    }
    return response.json()
  }
};
