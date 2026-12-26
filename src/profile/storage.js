export const PROFILE_KEY='tuimian-real-form-profile-v2';
export const CHECK_KEY='tuimian-real-form-check-v2';
export const SUBMIT_KEY='tuimian-real-form-submit-v2';
export const SNAPSHOT_KEY='oneform-previous-v1';
export const STORAGE_KEYS=[PROFILE_KEY,CHECK_KEY,SUBMIT_KEY];
export function readStore(storage=localStorage){return STORAGE_KEYS.map(key=>storage.getItem(key))}
export function isCurrent(original,storage=localStorage){return Boolean(original) && readStore(storage).every((value,i)=>value===original[i])}
export function writeStore(values,storage=localStorage){
  const before=readStore(storage);
  const written=[];
  try{
    values.forEach((value,i)=>{
      if(value===before[i])return;
      if(value===null)storage.removeItem(STORAGE_KEYS[i]);
      else storage.setItem(STORAGE_KEYS[i],value);
      written.push(i)
    });
    return values;
  }catch(error){
    for(const i of written.reverse()){
      if(before[i]===null)storage.removeItem(STORAGE_KEYS[i]);
      else storage.setItem(STORAGE_KEYS[i],before[i])
    }
    throw error
  }
}
