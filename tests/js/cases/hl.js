module.exports=function(M){ M.handlers.filter(h=>/BankChannel\(\)\.mOnTitleChange$/.test(h[0])).forEach((h,i)=>console.log(i,h[0].slice(-90), String(h[1]).slice(0,80).replace(/\n/g,' '))) }
