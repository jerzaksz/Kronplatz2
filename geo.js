// Łączy odcinki granicy w pierścienie wyłącznie po wspólnych końcach; niczego nie domyka na siłę.
function stitch(parts){
  const k=p=>p.join(), rest=parts.map(p=>p.slice()), rings=[], open=[];
  while(rest.length){
    let line=rest.shift(), grew=true;
    while(grew && k(line[0])!==k(line.at(-1))){
      grew=false;
      for(let i=0;i<rest.length;i++){
        let s=rest[i];
        if(k(s[0])===k(line.at(-1))) line=line.concat(s.slice(1));
        else if(k(s.at(-1))===k(line.at(-1))) line=line.concat(s.slice(0,-1).reverse());
        else if(k(s.at(-1))===k(line[0])) line=s.slice(0,-1).concat(line);
        else if(k(s[0])===k(line[0])) line=s.slice(1).reverse().concat(line);
        else continue;
        rest.splice(i,1); grew=true; break;
      }
    }
    (line.length>3 && k(line[0])===k(line.at(-1))?rings:open).push(line);
  }
  return {rings,open};
}
if(typeof module!=='undefined') module.exports=stitch;
