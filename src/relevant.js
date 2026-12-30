import { fingerprint } from './policy.js'

// Local matching only. Never manufacture or truncate individual memory records.
const weak = new Set(['我们','我们要','我要','帮我','这次','这个','今天','那个','然后','需要','一下','可以','现在','继续','进行','修改','完成','之前','工作','任务','问题','使用','不要','已经','还是','什么','应该','的是','我的','项目','文件','时候','请你','给我','the','and','with','this','that','for','from','please','your','have','can'])
function terms(raw) {
  const bag = new Set()
  for (const word of raw.normalize('NFKC').toLowerCase().match(/[\p{Script=Han}]+|[\p{Script=Latin}0-9_-]{2,}/gu)??[]) {
    if (/^\p{Script=Han}/u.test(word)) {
      for (let i=1;i<word.length;i++) bag.add(word.slice(i-1,i+1))
    } else bag.add(word)
  }
  for (const item of weak) bag.delete(item)
  return bag
}
export function relevant(items,query) {
  const tokens=terms(query), seen=new Set(), pinned=[], hits=[]
  for (const item of [...items].sort((a,b)=>Number(b.pinned)-Number(a.pinned)||Date.parse(b.updatedAt)-Date.parse(a.updatedAt))) {
    const id=fingerprint(item.content)
    if (seen.has(id)) continue
    seen.add(id)
    if (item.pinned || item.category==='rule') { pinned.push(item); continue }
    let score=0
    for (const term of terms(item.content)) if (tokens.has(term)) score+=Math.min(5,term.length)
    if (score>=2) hits.push({item,score})
  }
  return [...pinned,...hits.sort((a,b)=>b.score-a.score).slice(0,5).map(x=>x.item)]
}
