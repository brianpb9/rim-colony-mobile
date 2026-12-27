import {TILE_SIZE} from './constants';

export function drawWorkshop(ctx:CanvasRenderingContext2D,kind:string,x:number,y:number){
  ctx.save();ctx.translate(x,y);ctx.scale(TILE_SIZE/40,TILE_SIZE/40);
  function box(x:number,y:number,w:number,h:number,color:string,r=1){
    ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
  }
  function disc(x:number,y:number,r:number,color:string){
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
  }
  const iron='#2d383f',edge='#322620',wood='#99623d',gold='#e3af61';
  box(2,9,36,29,'#16212185',6);box(2,5,36,30,edge,4);box(4,7,32,25,wood,3);
  for(let i=0;i<4;i++){box(5,8+i*6,30,1,'#cb8954');box(5,12+i*6,30,1,'#603f32')}
  if(kind==='sewing_table'){
    box(7,17,19,17,'#193f48');box(8,18,17,15,'#61afab');
    for(let i=0;i<4;i++)box(10+i*4,29,2,1,'#c4e6d7');
    box(8,10,21,7,iron,2);box(21,12,8,11,iron);box(12,15,1,6,'#ede6dc');
    box(13,10,11,2,'#a9b4ae');box(8,22,23,3,iron);disc(26,14,5,iron);disc(26,14,3,gold);
    box(6,7,5,6,'#ec9879');box(6,7,5,1,'#ffe3b5');
  }else if(kind==='loom'){
    box(8,3,24,34,iron,2);
    for(let i=0;i<8;i++)box(9+i*3,5,2,30,['#d09e7d','#f4daae','#4b9c9d','#d5ab81'][i%4]);
    for(let i=0;i<4;i++)box(9,25+i*2,22,1,'#6c4036');
    for(const a of [4,19,32]){box(5,a,30,4,edge);box(6,a,28,2,gold)}
    box(13,15,14,3,'#af4f3a');
  }else if(kind==='forge'){
    box(4,5,20,26,'#635a53');box(7,1,12,10,iron);box(8,2,10,2,'#91a4a1');
    for(let i=0;i<3;i++)box(5,7+i*4,18,3,'#96765b');
    box(6,16,16,14,iron,6);disc(14,24,6,'#bf4f2c');disc(14,25,4,'#ffbb46');disc(14,26,2,'#fff3af');
    box(26,17,6,11,iron);box(23,26,12,4,iron);box(21,14,16,5,'#82909d');box(21,14,16,2,'#ced7dc');
  }else if(kind==='mill'){
    disc(16,19,14,iron);disc(16,18,12,'#968e7d');disc(16,17,10,'#c1b598');disc(16,17,4,iron);
    box(14,15,15,4,edge);disc(28,16,3,gold);box(23,22,13,13,'#d3aa6b',5);
    box(25,23,9,5,'#fff2cd',2);box(24,29,11,2,'#ae774b');
  }else if(kind==='herb_bench'){
    for(let i=0;i<3;i++){box(7+9*i,8,6,10,iron);box(8+i*9,10,4,7,['#ef9480','#99d898','#72c3ca'][i]);box(8+i*9,7,4,3,gold)}
    disc(14,25,7,iron);disc(14,24,5,'#9ac372');box(14,20,11,3,'#e6dbac');
    box(23,23,10,9,'#ede0bd');box(27,24,2,7,'#be4834');box(25,26,6,2,'#be4834');
  }else{
    box(6,6,28,24,iron,5);box(8,8,24,19,'#4a7881',4);
    box(9,9,22,13,'#92dbdf',5);box(10,11,20,10,'#26637d',4);
    box(14,13,10,2,'#7ec8e1');box(17,24,6,12,iron);disc(20,28,4,gold);disc(20,28,2,iron);
  }
  ctx.restore();
}
