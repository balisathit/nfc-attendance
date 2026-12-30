const R=Date.now; const off=R()-new Date('2026-12-25T10:00:00+07:00').getTime(); Date.now=()=>R()-off;
const D=Date; global.Date=class extends D{constructor(...a){a.length?super(...a):super(Date.now())} static now(){return R()-off}};
