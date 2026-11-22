import {assertRawWindow,rawSampleQuery} from './raw-sample-query';
it('refuses expired, future, empty and invalid windows',()=>{
 expect(()=>assertRawWindow(100000,110000,120000)).not.toThrow();
 for(const [a,b] of [[-52801,110000],[100000,120001],[110000,100000],[110000,110000],[NaN,110000]])expect(()=>assertRawWindow(a,b,120000)).toThrow();
});
it.each(['min','max','avg','last'] as const)('reduces original source rows with %s',op=>{
 const q=rawSampleQuery('metrics.metrics_demo_vm',['cpu'],['cpu','time','item_id'],['id-a'],100000,110000,op);
 expect(q.sql).toContain('FROM "metrics"."metrics_demo_vm"');
 expect(q.sql).toContain(op==='last'?'last("cpu", "time")':`${op}("cpu")`);
 expect(q.sql).toContain('"time" >= $2 AND "time" < $3');expect(q.sql).toContain('count("cpu")');
 expect(q.sql).not.toMatch(/time_bucket|_5m|_1m/);
 expect(q.params).toEqual([['id-a'],new Date(100000000),new Date(110000000)]);
});
it('rejects generated columns, unverified names and rollup tables',()=>{
 for(const [table,key] of [['metrics.metrics_demo_vm','cpu_max'],['metrics.metrics_demo_vm_5m','cpu'],['metrics.metrics_demo_vm','cpu;DROP']])
  expect(()=>rawSampleQuery(table,[key],['cpu'],['a'],100000,110000,'min')).toThrow();
});
