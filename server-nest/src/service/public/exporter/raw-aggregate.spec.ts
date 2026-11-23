const mockRaw=jest.fn(),mockFind=jest.fn(),mockLicense=jest.fn(),mockDefinition=jest.fn();
jest.mock('../../../config/dataSource',()=>({getDataSource:()=>({getRepository:()=>({find:mockFind})})}));
jest.mock('../../../config/License',()=>({License:{checkTechnology:(...a:unknown[])=>mockLicense(...a)}}));
jest.mock('../../../entity/objectItem.entity',()=>({ObjectItem:class ObjectItem{}}));
jest.mock('../../metrics/PerformanceBuilder',()=>({PerformanceBuilder:class {
 constructor(public keys:string[],public ids:string[]){}
 getRawAggregates(...args:unknown[]){return mockRaw(this.keys,this.ids,...args);}
}}));
jest.mock('../../metrics/MetricsWrapper',()=>({MetricsWrapper:{getMetricFindClass:(...args:unknown[])=>mockDefinition(...args)}}));
import {aggregateRawSamples,RAW_AGGREGATE_SCHEMA,RawAggregateBody} from './raw-aggregate';
const resolver={requireVisibleByIds:jest.fn()},now=1790085600000;
const body:RawAggregateBody={uuids:['vm-a'],metric:['cpu'],start:now-3600000,end:now-1000,values:'avg'};
beforeEach(()=>{
 jest.spyOn(Date,'now').mockReturnValue(now);
 resolver.requireVisibleByIds.mockReset().mockResolvedValue([{item_id:'vm-a'}]);
 mockFind.mockReset().mockResolvedValue([{item_id:'vm-a',label:'variant',hw_type:'demo',subsystem:'vm',hw_type_entity:{class:'virtualization'}}]);
 mockLicense.mockReset().mockResolvedValue(true);mockRaw.mockReset();
 mockDefinition.mockReset().mockResolvedValue({unit:'percent',shortcut:'%',label:'CPU'});
});
afterEach(()=>jest.restoreAllMocks());
it.each([['min',2],['max',13],['avg',7],['last',8]] as const)('preserves %s of [2,13,5,8]',async(op,value)=>{
 mockRaw.mockResolvedValue({'vm-a':{cpu:{value,count:4,first:'start',last:'end'}}});
 const got=await aggregateRawSamples({user_id:1,group_ids:[]} as any,{...body,values:op},resolver as any);
 expect(got.items[0]).toMatchObject({item_id:'vm-a',contributed_key:'cpu',value,sample_count:4,unit:'percent'});
 expect(got.metadata).toMatchObject({sample_basis:'raw',values:op,retention_seconds:172800});
 expect(mockRaw).toHaveBeenCalledWith(['cpu'],['vm-a'],body.start/1000,body.end/1000,op);
});
it.each([0,null])('distinguishes zero and no samples (%s)',async value=>{
 mockRaw.mockResolvedValue({'vm-a':{cpu:{value,count:value===null?0:4,first:null,last:null}}});
 const got=await aggregateRawSamples({user_id:1} as any,body,resolver as any);expect(got.items[0].value).toBe(value);
});
it('never reads a hidden or unlicensed item',async()=>{
 resolver.requireVisibleByIds.mockRejectedValueOnce(new Error('forbidden'));
 await expect(aggregateRawSamples({user_id:1} as any,body,resolver as any)).rejects.toThrow('forbidden');
 expect(mockFind).not.toHaveBeenCalled();expect(mockRaw).not.toHaveBeenCalled();
 mockLicense.mockResolvedValue(false);
 await expect(aggregateRawSamples({user_id:1} as any,body,resolver as any)).rejects.toThrow('license');expect(mockRaw).not.toHaveBeenCalled();
});
it('rejects expired windows and unavailable physical columns without fallback',async()=>{
 await expect(aggregateRawSamples({user_id:1} as any,{...body,start:now-172801000},resolver as any)).rejects.toThrow('48 hours');expect(mockRaw).not.toHaveBeenCalled();
 mockRaw.mockRejectedValue(new Error('raw sample source is unavailable'));
 await expect(aggregateRawSamples({user_id:1} as any,body,resolver as any)).rejects.toThrow('raw sample');
});
it('requires explicit bounded IDs, keys and time and rejects unsupported operands',()=>{
 expect(RAW_AGGREGATE_SCHEMA.validate(body).error).toBeUndefined();
 for(const bad of [{...body,scope:{}},{...body,metricFilter:{}},{...body,valuesInterval:'lastDay'},{...body,uuids:[]},{...body,values:'sum'},{...body,start:undefined}])expect(RAW_AGGREGATE_SCHEMA.validate(bad).error).toBeDefined();
});
it('rejects a vanished item or undefined metric before reading samples',async()=>{
 mockFind.mockResolvedValueOnce([]);
 await expect(aggregateRawSamples({user_id:1} as any,body,resolver as any)).rejects.toThrow('no longer available');
 mockDefinition.mockResolvedValue({});
 await expect(aggregateRawSamples({user_id:1} as any,body,resolver as any)).rejects.toThrow('not defined');
 expect(mockRaw).not.toHaveBeenCalled();
});
