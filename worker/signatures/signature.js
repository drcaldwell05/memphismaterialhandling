const signature = (()=>{
// Keep preview scaling, Outlook table widths and the downloaded layout in sync.
const widths=Object.freeze({river:610,classic:574,letter:550,short:405});
// MMH's office is a shared part of the full signature, like the logo and skyline.
const street='3832 Watman Ave.', locality='Memphis, TN 38118';
const directions='https://www.google.com/maps/search/?api=1&query=3832+Watman+Ave+Memphis+TN+38118';
const logo=artwork['assets/mark.png'],river=artwork['assets/riverfront.png'];
const green = '#173f35', copper = '#99512d', accent='#b86840', text = '#334e46', muted = '#4a625a';
const sans = 'Arial,Helvetica,sans-serif', serif = "Georgia,'Times New Roman',serif";
const tableStyle = 'border-collapse:collapse;border-spacing:0;mso-table-lspace:0pt;mso-table-rspace:0pt;';
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const phone = s => {const d=s.replace(/\D/g,'');return 'tel:+'+(s.trim().startsWith('+')||d.length!==10?d:'1'+d)};
const row = (...cells) => '<tr>' + cells.join('') + '</tr>';
const cell = (html,style='',align='middle',attr='') => `<td valign="${align}"${attr} style="padding:0;vertical-align:${align};text-align:left;font-family:${sans};font-size:0;line-height:0;${style}">${html}</td>`;
const line = (html,style,align) => row(cell(html,style,align));
const table = (rows,style='',attrs='') => `<table role="presentation" border="0" cellspacing="0" cellpadding="0"${attrs} style="${tableStyle}${style}">${rows}</table>`;
const wide = (w,rows) => table(rows,`width:100%;max-width:${w}px;`,` width="${w}"`);
const img = (src,w,h,alt,fluid=false) => `<img border="0" src="${src}" width="${w}" height="${h}" alt="${alt}" style="display:block;border:0;outline:none;width:${fluid?'100%':w+'px'};max-width:${w}px;height:${fluid?'auto':h+'px'};font-family:${sans};color:${green};font-size:12px;line-height:16px;" />`;
const font = (size,lh,color,weight=400,ls=0,family=sans) => `font-family:${family};font-size:${size}px;line-height:${lh}px;mso-line-height-rule:exactly;font-weight:${weight};color:${color};${ls?'letter-spacing:'+ls+'px;':''}`;
const link = (href,html,style='') => `<a href="${escape(href)}" style="text-decoration:none;${style}">${style?'<span style="'+style+'">'+html+'</span>':html}</a>`;
const titleLine = (body,style,extra='') => line(`<span style="${style}">${body}</span>`,style+extra);
const caps = (s,x=1.4,color=copper) => `<span style="${font(10,16,color,700,x)}">${escape(s.toUpperCase())}</span>`;

// Side-by-side on wide messages, naturally wrapped in narrow reading panes.
// Ghost tables let Word-based renderers place the same columns at fixed widths.
function pair(a,b,left,right) {
 const col = (w,html) => `<div style="display:inline-block;width:100%;max-width:${w}px;vertical-align:middle;text-align:left;">${html}</div>`;
 return `<!--[if mso]><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="${a+b}"><tr><td valign="middle" width="${a}"><![endif]-->${col(a,left)}<!--[if mso]></td><td valign="middle" width="${b}"><![endif]-->${col(b,right)}<!--[if mso]></td></tr></table><![endif]-->`;
}
const hairline = (length=48) => table(row(cell('&nbsp;',`width:${length}px;border-top:2px solid ${accent};font-size:1px;line-height:1px;`,'top',` width="${length}"`),cell('&nbsp;','border-top:1px solid #c9d7d0;font-size:1px;line-height:1px;','top')),'width:100%;',' width="100%"');
const skyline = w => img(river,w,Math.round(w*249/1146),'',true);

function render(person,design,reply=false) {
 const p = person;
 const name=escape(p.name), title=escape(p.title), company=escape(p.company);
 const website = escape(p.web.replace(/^https:\/\/(?:www\.)?/i,'').replace(/\/$/,''));
 const plain = [p.name,p.title,p.company,...(reply?[]:[street,locality]),'Direct '+p.direct,...(reply?[]:[p.office?'Office '+p.office:'',p.email,p.web].filter(Boolean))].join('\r\n');

 const direct = (size=18,lh=24)=>link(phone(p.direct),escape(p.direct).replaceAll(' ','&nbsp;'),font(size,lh,green,700,-.25));
 const office = (size=14,lh=22)=>link(phone(p.office),escape(p.office).replaceAll(' ','&nbsp;'),font(size,lh,muted,400));
 const email = (size=13,lh=20)=>link('mailto:'+p.email,escape(p.email),font(size,lh,text,400)+'overflow-wrap:anywhere;word-break:break-word;');
 const site = (size=13,lh=20)=>link(p.web,website,font(size,lh,'#21614f',400)+'overflow-wrap:anywhere;word-break:break-word;');
 const mark = w=>link(p.web,img(logo,w,Math.round(w*180/172),'MMH'));
 const nameStyle = size=>{const n=p.name.length>19?Math.min(23,size):size;return font(n,n+6,green,400,-.75,serif)+'overflow-wrap:anywhere;'};
 const address = (size,leading,gap) => {
   const style=font(size,leading,muted);
   return line(link(directions,escape(street)+'<br>'+escape(locality),style),style+'padding-top:'+gap+'px;');
 };
 const role = (ls=1.65,before=3) => titleLine(escape(p.title.toUpperCase()),font(10.5,16,copper,700,p.title.length > 25 ? .7 : ls)+'overflow-wrap:anywhere;','padding-top:'+before+'px;');
 const identity = (size=30) => table(titleLine(name,nameStyle(size))+role());
 const companyParts=escape(p.company.toUpperCase()).split(' ');
 const brand = (size=19) => table(titleLine(companyParts[0],font(size,size+4,green,700,size*.258)+'overflow-wrap:anywhere;')+titleLine(companyParts.slice(1).join(' '),font(size*.51,15,green,700,size*.052),'padding-top:1px;')+address(12,15,4));
 const inlineBrand = () => table(row(cell(mark(43),'padding-right:13px;'),cell(brand())));
 const numbers = (roomy=false) => table(
   row(cell(caps('Direct',1.2),'padding-right:13px;'+font(10,24,copper,700)),cell(direct(18,roomy?26:24),font(18,roomy?26:24,green,700)))+
   (p.office?row(cell(caps('Office',1.2,muted),'padding-right:13px;'+font(10,21,muted,700)),cell(office(14,roomy?23:22),font(14,roomy?23:22,muted))):'')
 );
 const contacts = () => {
   const roomy=design==='river', leading=roomy?22:20;
   return table(line(numbers(roomy))+
     line(email(13,leading),font(13,leading,text)+(roomy?'padding-top:9px;':'padding-top:5px;'))+
     line(site(13,leading),font(13,leading,green)));
 };
 const profile = (html,after=10) => table(line(html,`padding-bottom:${after}px;`));
 const contactCol = () => table(line(contacts(),'border-left:1px solid #b96c44;padding-left:19px;'));
 let html;
 if(reply){
   html = wide(widths.short, titleLine(name,nameStyle(21))+
     line(`<span style="${font(12,18,copper,600)}">${title}</span>&nbsp; <span style="color:#acbdb5;">&#183;</span>&nbsp; ${link(p.web,company,font(12,18,green,600)+'overflow-wrap:anywhere;')}`,font(12,18,text)+'padding-top:1px;overflow-wrap:anywhere;')+
     line(caps('Direct',1.1)+'&nbsp;&nbsp;'+direct(15,21),font(13,21,green)+'padding-top:3px;'));
 }else if(design==='classic'){
   html=wide(widths.classic,
      line(pair(270,widths.classic-270,profile(identity(31),6),contactCol()),'padding-bottom:15px;')+
      line(hairline(44))+
      line(pair(244,widths.classic-244,inlineBrand(),skyline(widths.classic-244)),'padding-top:10px;'));
 }else if(design==='letter'){
   const top=pair(widths.letter-210,210,identity(31),inlineBrand());
   const bottom=pair(234,widths.letter-234,profile(numbers(),3),table(line(email(13.5,22),font(13.5,22,text)+'padding-left:20px;border-left:1px solid #d1ded7;')+line(site(13.5,22),font(13.5,22,green)+'padding-left:20px;border-left:1px solid #d1ded7;')));
   html=wide(widths.letter,line(top,'padding-bottom:9px;')+line(hairline(44))+line(bottom,'padding-top:10px;')+line(skyline(widths.letter),'padding-top:7px;'));
 }else if(design==='river'){
   // The name and direct number start on the same row. The city and website
   // finish together, with the logo centered against the full identity block.
   const details=table(
     titleLine(name,nameStyle(28))+
     role(1.45,1)+
     titleLine(company,font(13,17,green,700)+'overflow-wrap:anywhere;','padding-top:3px;')+
     address(12.5,16,0)
   );
   const header=table(row(cell(mark(56),'padding-right:14px;'),cell(details)));
   html=wide(widths.river,line(pair(306,widths.river-306,header,contactCol()))+
     line(skyline(widths.river),'padding-top:6px;'));
 }else throw Error('Unknown design');
 return {html,plain};
}
return Object.assign(render,{widths});
})();
