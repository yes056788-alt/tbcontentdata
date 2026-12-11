const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('matched cost UI presents partial values without labeling them complete or fabricating ROI',()=>{
 const source=fs.readFileSync(require.resolve('../web-tool/report.js'),'utf8');
 const cut=source.indexOf('  window.TaobaoReportExport = Object.freeze({');
 const window={addEventListener(){},setTimeout,clearTimeout};window.self=window;window.top=window;
 vm.runInNewContext(source.slice(0,cut)+'window.renderMatch=buildXhsMatchedCosts;})();',{
  window,document:{documentElement:{classList:{add(){}}},getElementById(){return null;}},
  location:{search:'?builder=1',origin:'https://example.test'},URL,URLSearchParams,setTimeout,clearTimeout,console,structuredClone,
 });
 const html=window.renderMatch({costMatching:{schemaVersion:1,store:{creator:110,advertising:70,total:180,coverage:'partial'},projects:[{id:'p1',name:'<script>bad</script>',creator:110,advertising:70,total:180,coverage:'partial'}],orders:[],notes:[],unassignedOrders:{total:20},unassignedProjects:{total:0}}});
 assert.match(html,/¥180/);assert.match(html,/不代表完整总成本/);assert.match(html,/不据此计算正式 ROI/);
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>bad/);
 assert.match(html,/待分配到订单：¥20/);
 assert.equal(window.renderMatch({}), '');
});
