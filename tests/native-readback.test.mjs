import test from 'node:test';
import assert from 'node:assert/strict';
import {reverseProjection} from '../mcp/vision/reverse-projection.mjs';
import {operationMeasurement} from '../mcp/operation-measurement.mjs';

const views=['front','top','right'];
const dimensions=[64,42,16];
function input(){
  const sourceViews=views.map(id=>({id,kind:'view',reviewed:true}));
  return {approved:true,sourceViews,
    ir:{size_mm:dimensions,frames:['XZ','XY','YZ'].map((axes,i)=>({view_id:views[i],axes:[...axes]}))},
    request:views.map(view=>({view,view_id:view})),
    comparison:{document_id:'native',expected_revision:3,complete:true,matches:views.map(view=>({
      view,candidates:[{view_id:view,direct:{found:1,coverage:1},ratio_error:0}]}))},
    observation:{context:{document:{document_id:'native',revision:3}},
      measurement:{valid:true,body_count:1,size_mm:dimensions}}};
}
test('Fitted contours cannot accept physically scaled models or the wrong body count',()=>{
  const fixture=input();
  assert.equal(reverseProjection(fixture).status,'verified');
  fixture.observation.measurement.size_mm=dimensions.map(value=>2*value);
  assert.equal(reverseProjection(fixture).dimensions.code,'PASSPORT_NATIVE_SIZE_OR_BODY_COUNT');
  fixture.observation.measurement.size_mm=dimensions;
  fixture.observation.measurement.body_count=2;
  assert.equal(reverseProjection(fixture).status,'inconsistent');
});
test('Missing and extra contours are tested independently, with the unmirrored alignment',()=>{
  for(const key of ['found','coverage']){
    const fixture=input();
    const candidate=fixture.comparison.matches[0].candidates[0];
    candidate[key]=1;
    candidate.mirror=true;
    candidate.direct[key]=.6;
    const result=reverseProjection(fixture);
    assert.equal(result.status,'inconsistent');
    assert.equal(result.checks[0][key==='found'?'extra_fraction':'missing_fraction'],.4);
  }
});
test('Unreviewed axes, arbitrary crops, missing planes and stale native observations are insufficient',()=>{
  for(const change of [
    fixture=>{fixture.approved=false;},
    fixture=>{fixture.ir.frames[0].axes=['Y','Z'];},
    fixture=>{fixture.comparison.matches[1].candidates[0].view_id='front';},
    fixture=>{fixture.request[1].box=[0,0,100,100];},
    fixture=>{fixture.comparison.matches.pop();},
    fixture=>{fixture.observation.context.document.revision=2;}
  ]){
    const fixture=input();
    change(fixture);
    assert.equal(reverseProjection(fixture).status,'insufficient');
  }
});
test('Operation readback keeps actual quantities, deltas, mismatch and missing properties separate',()=>{
  const receipt={id:'boolean',status:'succeeded',measurements:{model:{
    before:{valid:true,size_mm:[64,42,16],body_count:1,volume_mm3:43008},
    after:{valid:true,size_mm:[64,42,16],body_count:1,volume_mm3:41000}
  }}};
  const measured=operationMeasurement(receipt);
  assert.equal(measured.status,'measured');
  assert.equal(measured.delta.volume_mm3,-2008);
  assert.ok(measured.unavailable_after.includes('mass_kg'));
  receipt.status='verification_failed';
  receipt.checks=[{scope:'model',quantity:'volume_mm3',actual:41000,expected:43000,passed:false}];
  assert.equal(operationMeasurement(receipt).status,'mismatch');
  receipt.measurements.model.after={valid:false,body_count:0};
  receipt.checks=[];
  assert.equal(operationMeasurement(receipt).status,'no_valid_solid_measurement');
  assert.equal(operationMeasurement({...receipt,status:'outcome_unknown'}),undefined);
});
