const fs=require('node:fs'),test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
test('assistant-reviewed archive does not trigger forced reclassification and retains its profile',()=>{
 const source=fs.readFileSync(require.resolve('../web-tool/report.js'),'utf8');
 const cut=source.indexOf('  window.TaobaoReportExport = Object.freeze({');
 let scheduled=0;const window={addEventListener(){},setTimeout(){scheduled++;},clearTimeout};window.self=window;window.top=window;
 vm.runInNewContext(source.slice(0,cut)+`window.verify=function(){
 xhsAnalysis={storeId:'fixture',pgy:{facts:[{noteId:'n'}],searchKeywordProfile:{id:'cross-industry-generic-v1'},searchClassification:{schema:'xhsSearchClassificationArchiveV1',schemaVersion:1,status:'complete',engine:{provider:'assistant'},entries:[]}}};
 projectDirectory={stores:[{id:'fixture',classification:{profileId:'health-supplements-v1'}}]};
 scheduleXhsSearchClassification();return xhsPgyClassificationOptions(xhsAnalysis,xhsAnalysis.pgy).profileId;
};})();`,{window,document:{documentElement:{classList:{add(){}}},getElementById(){return null;}},location:{search:'?archive=fixture',origin:'https://example.test'},URL,URLSearchParams,setTimeout,clearTimeout,console,structuredClone});
 assert.equal(window.verify(),'cross-industry-generic-v1');assert.equal(scheduled,0);
});
