'use strict';
window.BaseerA11y={
    announce(message){
        const el=document.getElementById('appStatus');
        if(el){
            el.textContent='';
            requestAnimationFrame(()=>{el.textContent=message})}},
            focusHeading(view){
                const heading=view.querySelector('h2');
                if(heading){heading.setAttribute('tabindex','-1');
                    heading.focus()
                }
            }
        };
