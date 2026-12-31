// Blender coordinates, mm. The side profile follows the annotated red line.
// Depth and thickness are estimates, not measurements from the photo.
export const baffle={profile:[[250,320],[264,320],[316,277],[316,263]],depth:[20,180],thickness:1.6,minWidth:20,maxWidth:180,defaultWidth:160}
export const widthOf=value=>Number.isFinite(value)?Math.min(baffle.maxWidth,Math.max(baffle.minWidth,value)):baffle.defaultWidth
export const depthOf=value=>{const half=widthOf(value)/2;return [100-half,100+half]}

export function insideBaffle([x,y,z],width){
  const [front,back]=depthOf(width)
  if(y<front||y>back)return false
  return baffle.profile.slice(1).some(([bx,bz],i)=>{
    const [ax,az]=baffle.profile[i],dx=bx-ax,dz=bz-az
    const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)))
    return Math.hypot(x-ax-t*dx,z-az-t*dz)<=baffle.thickness/2
  })
}

// Segment/finite-sheet intersections work between cell centres, allowing a
// thin separator without inflating it to the 12.5 mm airflow grid pitch.
export function crossesBaffle(a,b,width){
  const [front,back]=depthOf(width)
  if(insideBaffle(a,width)||insideBaffle(b,width))return true
  for(let i=1;i<baffle.profile.length;i++){
    const [x,z]=baffle.profile[i-1],[bx,bz]=baffle.profile[i]
    const dx=bx-x,dz=bz-z
    const sa=(a[0]-x)*dz-(a[2]-z)*dx,sb=(b[0]-x)*dz-(b[2]-z)*dx
    if(sa*sb>0||Math.abs(sa-sb)<1e-9)continue
    const t=sa/(sa-sb),px=a[0]+t*(b[0]-a[0]),pz=a[2]+t*(b[2]-a[2])
    const y=a[1]+t*(b[1]-a[1]),u=((px-x)*dx+(pz-z)*dz)/(dx*dx+dz*dz)
    if(t>=0&&t<=1&&u>=0&&u<=1&&y>=front&&y<=back)return true
  }
  return false
}
