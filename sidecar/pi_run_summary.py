#!/usr/bin/env python3
import json, os, sys
from collections import Counter
from pathlib import Path
run=Path(sys.argv[1]); src=run/'pi-session.jsonl'
entries=[]
if src.exists():
    for line in src.read_text(encoding='utf-8').splitlines():
        try: entries.append(json.loads(line))
        except json.JSONDecodeError: pass
roles=Counter(); types=Counter(); models=Counter(); providers=Counter(); stops=Counter(); usage=Counter(); tools=[]
for idx,r in enumerate(entries,1):
    types[r.get('type','unknown')]+=1
    m=r.get('message') or {}
    role=m.get('role')
    if role: roles[role]+=1
    if m.get('model'): models[str(m['model'])]+=1
    if m.get('provider'): providers[str(m['provider'])]+=1
    if m.get('stopReason'): stops[str(m['stopReason'])]+=1
    u=m.get('usage') or {}
    for k in ('input','output','cacheRead','cacheWrite','totalTokens'):
        if isinstance(u.get(k),(int,float)): usage[k]+=u[k]
    c=m.get('content')
    if isinstance(c,list):
        for part in c:
            if isinstance(part,dict) and part.get('type')=='toolCall':
                tools.append({'entry':idx,'id':part.get('id'),'name':part.get('name'),
                              'arguments':part.get('arguments'),'timestamp':r.get('timestamp')})
required=[x.strip() for x in os.environ.get('REQUIRED_TOOLS','').split(',') if x.strip()]
names=[x['name'] for x in tools]
missing=[x for x in required if x not in names]
summary={'entries':len(entries),'entry_types':dict(types),'message_roles':dict(roles),
         'models':dict(models),'providers':dict(providers),'stop_reasons':dict(stops),
         'token_usage_sums':dict(usage),'tool_call_count':len(tools),'tool_names':names,
         'required_tools':required,'missing_required_tools':missing,
         'duplicate_tool_names':{k:v for k,v in Counter(names).items() if v>1},'tool_calls':tools}
(run/'summary.json').write_text(json.dumps(summary,indent=2)+'\n')
lines=['# Pi tool contract summary','',f"Entries: {len(entries)}",f"Tool calls: {len(tools)}",
       f"Missing required tools: {missing or 'none'}",'', '| Entry | Tool | Call ID | Arguments |','|---:|---|---|---|']
for x in tools:
    args=json.dumps(x['arguments'],ensure_ascii=False).replace('|','\\|')
    lines.append(f"| {x['entry']} | {x['name']} | {x['id']} | {args[:500]} |")
(run/'tool-summary.md').write_text('\n'.join(lines)+'\n')
print(json.dumps({'entries':len(entries),'tool_calls':len(tools),'missing_required_tools':missing}))
