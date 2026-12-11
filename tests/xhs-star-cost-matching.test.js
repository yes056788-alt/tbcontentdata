const assert=require('node:assert/strict');
const test=require('node:test');
const {reconcileStarCostMatching}=require('../xhs/analysis');
function fixture(){return {
 dateRange:{from:'2026-08-01',to:'2026-09-18'},
 pgy:{coverage:'complete',facts:[{noteId:'n1',sourceKey:'c1',publishDate:'2026-06-01',costs:{cooperation:100,platformFee:10}},{noteId:'n2',sourceKey:'c2',costs:{cooperation:200,platformFee:20}}]},
 spotlight:{daily:[{noteId:'n1',accountId:'a',date:'2026-08-02',spend:30},{noteId:'n1',accountId:'b',date:'2026-08-02',spend:40},{noteId:'n1',date:'2026-07-01',spend:999},{noteId:'n2',date:'2026-08-02',spend:50}]},
 notes:[{noteId:'n1',publishDate:'2026-06-01',task:{orderIds:['o1'],projectIds:['p1']}},{noteId:'n2',task:{orderIds:['o2'],projectIds:['p1']}}],
 star:{coverage:'complete',orders:[{id:'o1',projectId:'p1',businessIdentityVerified:true},{id:'o2',projectId:'p1',businessIdentityVerified:true},{id:'project_report:p1:old',reportOrderId:'old',projectId:'p1',source:'project_report',businessIdentityVerified:false}],projects:[{id:'p1',name:'项目一'}],coverageIssues:[{code:'adstar_report_order_unverified',severity:'critical',platform:'adstar',count:1}]},
 quality:{decisionReady:false,issues:[{code:'adstar_report_order_unverified',severity:'critical',platform:'adstar',count:1}]},actions:[{action:'collect_more'}],
};}
test('matches old-publish-date creator fees and in-range ads from multiple accounts once per note',()=>{
 const s=reconcileStarCostMatching(fixture());
 assert.equal(s.star.costMatching.store.creator,330);assert.equal(s.star.costMatching.store.advertising,120);
 assert.equal(s.star.costMatching.store.total,450);
 assert.equal(s.star.costMatching.orders.find(o=>o.id==='o1').total,180);
 assert.equal(s.star.costMatching.projects[0].total,450);
 assert.equal(s.star.projects[0].costs.total,450);
 assert.equal(s.star.orders.find(o=>o.id==='o1').costs.creator,110);
 assert.equal(s.quality.issues.some(i=>i.code==='adstar_report_order_unverified'),false);
 assert.equal(s.star.costMatching.unusedReportOrderCount,1);
});
test('partial Juguang still computes observed spend without declaring complete or enabling decisions',()=>{
 const s=fixture();s.quality.issues.push({code:'platform_incomplete',platform:'juguang',severity:'critical'});
 const r=reconcileStarCostMatching(s);assert.equal(r.star.costMatching.store.total,450);
 assert.equal(r.star.costMatching.store.coverage,'partial');assert.equal(r.quality.decisionReady,false);
});
test('same-project ambiguous orders roll cost to project and store, not to both orders',()=>{
 const s=fixture();s.notes[0].task.orderIds=['o1','o2'];
 const r=reconcileStarCostMatching(s);const m=r.star.costMatching;
 assert.equal(m.store.total,450);assert.equal(m.projects[0].total,450);
 assert.equal(m.orders.find(o=>o.id==='o1').total,0);
 assert.equal(m.orders.find(o=>o.id==='o1').unallocatedNoteCount,1);
 assert.equal(m.orders.find(o=>o.id==='o2').total,270);
 assert.equal(m.unassignedOrders.total,180);
});
test('cross-project ambiguity is counted only at store level and remains visible',()=>{
 const s=fixture();s.star.projects.push({id:'p2'});s.star.orders[1].projectId='p2';
 s.notes[0].task={orderIds:['o1','o2'],projectIds:['p1','p2']};s.notes[1].task.projectIds=['p2'];
 const m=reconcileStarCostMatching(s).star.costMatching;
 assert.equal(m.store.total,450);assert.equal(m.projects.reduce((n,p)=>n+p.total,0),270);
 assert.equal(m.unassignedProjects.total,180);
});
test('report-only orders with active notes retain identity warning and calculated costs',()=>{
 const s=fixture();s.notes[0].task={reportOrderIds:['old'],projectIds:['p1']};
 const r=reconcileStarCostMatching(s),o=r.star.costMatching.orders.find(o=>o.id==='project_report:p1:old');
 assert.equal(o.total,180);assert.equal(o.businessIdentityVerified,false);
 assert.equal(r.quality.issues.find(i=>i.code==='adstar_report_order_unverified').count,1);
});
test('missing facts are explicitly partial, duplicate source notes are not counted twice, and replay is idempotent',()=>{
 const s=fixture();s.pgy.facts.push({...s.pgy.facts[0]});s.notes.push({...s.notes[0]});s.notes.push({noteId:'missing',task:{projectIds:['p1']}});
 const r=reconcileStarCostMatching(s);assert.equal(r.star.costMatching.store.total,450);
 assert.equal(r.star.costMatching.store.missingCreatorNoteCount,1);
 assert.equal(r.star.costMatching.store.coverage,'partial');
 assert.deepEqual(reconcileStarCostMatching(r),r);
});
