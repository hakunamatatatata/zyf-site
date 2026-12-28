// Shared air temperatures, in degrees above the current room temperature.
export const scale=[[0,0x1750ed],[2,0x00befb],[5,0x19dfac],[8,0xe2ee54],[12,0xffaa26],[16,0xff662c],[20,0xf83554]]
export function heatColor(t,s){
  const d=Math.min(20,Math.max(0,(t??s.ambient)-s.ambient))
  for(let i=1;i<scale.length;i++){
    const [x,a]=scale[i-1],[y,b]=scale[i]
    if(d<=y){
      const u=(d-x)/(y-x)
      const chan=n=>Math.round((a>>n&255)*(1-u)+(b>>n&255)*u)
      return chan(16)*65536+chan(8)*256+chan(0)
    }
  }
  return scale[0][1]
}
export const hex=n=>'#'+n.toString(16).padStart(6,'0')
export const tempColor=(t,s)=>hex(heatColor(t,s))
export const gradient='linear-gradient(90deg,'+scale.map(([v,c])=>hex(c)+' '+v*5+'%').join(',')+')'
