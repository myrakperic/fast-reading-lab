"use strict";

const downloadQuestReport = (() => {
  let library;

  function loadScript(path) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = path;
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        reject(new Error("PDF library could not be loaded"));
      };
      document.head.append(script);
    });
  }

  function pdfEngine() {
    library ??= (async () => {
      if (!window.pdfMake) await loadScript("./vendor/pdfmake.min.js");
      await loadScript("./vendor/vfs_fonts.js");
      return window.pdfMake;
    })().catch(error => {
      library = null;
      throw error;
    });
    return library;
  }

  return async (headings, rows, classSize) => {
    const today = new Date();
    const date = new Intl.DateTimeFormat("en-US", {dateStyle:"medium"}).format(today);
    const title = classSize ? "Word Quest class report" : "Word Quest progress report";
    const scope = classSize ? `${classSize} student ${classSize === 1 ? "file" : "files"}` : "This browser";
    const definition = {
      pageSize:"LETTER",
      pageMargins:[38,36,38,50],
      info:{title,author:"Reading Lab"},
      defaultStyle:{fontSize:10,color:"#14251d"},
      content:[
        {text:"READING LAB",color:"#37572d",bold:true,characterSpacing:1.2},
        {text:title,fontSize:25,bold:true,margin:[0,5,0,5]},
        {text:`${scope}  |  ${date}`,color:"#46594d",margin:[0,0,0,16]},
        {table:{
          headerRows:1,dontBreakRows:true,keepWithHeaderRows:1,
          widths:[31,"*",46,65,65,53,53,56],
          body:[headings.map(text => ({text,bold:true,fillColor:"#e9f1e6"})),
            ...rows.map(row => row.map((value, index) => ({text:String(value),alignment:index === 1 ? "left" : "center"}))) ]
        },layout:"lightHorizontalLines"},
        {text:"Independent attempts are answers without a clue or Spanish gloss. Mastery requires independent success in different contexts across more than one session.",
          fontSize:9,color:"#46594d",margin:[0,12,0,0]}
      ],
      footer:(page,total) => ({text:`Page ${page} of ${total}`,alignment:"right",fontSize:9,margin:[38,15,38,0]})
    };
    const engine = await pdfEngine();
    const filename = classSize ? "word-quest-class-report.pdf" : "word-quest-progress-report.pdf";
    await new Promise(resolve => engine.createPdf(definition).download(filename,resolve));
  };
})();
