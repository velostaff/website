// Run in a separate empty After Effects 2020 instance only.
$.global.kwvStart=function(){
 var dir=Folder(Folder.temp.fsName+"/kwv-store-test");
 function log(s){var file=File(dir.fsName+'/ae-phase.txt');file.open('w');file.writeln(s);file.close()}
 try{
  if(parseInt(app.version)!==17 || !app.project || app.project.numItems || app.project.file){log("Existing session. No changes.");return}
  var folder=new Folder(dir.fsName+"/demo-"+(new Date()).getTime());folder.create();
  var c=app.project.items.addComp("Velo 400X",1280,720,1,8,30);
  c.bgColor=[.035,.035,.045];c.time=2;
  function title(name){
    var l=c.layers.addText(name),p=l.property("Source Text"),doc=p.value;
    doc.font="SFProDisplay-Bold";doc.fontSize=235;doc.fillColor=[1,1,1];doc.justification=ParagraphJustification.CENTER_JUSTIFY;p.setValue(doc);
    var r=l.sourceRectAtTime(0,false),x=r.left+r.width/2,y=r.top+r.height/2;l.anchorPoint.setValue([x,y]);l.position.setValue([640,360]);l.selected=true;
    return l
  }
  var text=title("400X");
  c.openInViewer();app.activeViewer.views[0].options.zoom=0.7;
  var projectFile=File(folder.fsName+'/Timeline.aep');app.project.save(projectFile);
  var parts=[text];
  function phase(idx){
    var order=[0,1,8,2,3,4,5,6,7];var i=order[idx];
    try{
      if(!app.project.file||app.project.file.fsName!==projectFile.fsName){log("Project changed");return;}
      if(i===1){
        var rect=text.sourceRectAtTime(0,false);
        text.anchorPoint.setValue([rect.left,rect.top+rect.height]);text.position.setValue([640-rect.width/2,360+rect.height/2])
      }
      if(i===8){
        text.remove();parts=[];
        for(var j=1;j<=2;j++){var layer=c.layers.addSolid([.055,.055,.065],"Shot 0"+j,1280,720,1,8);layer.label=[9,10,11,14][j-1];layer.startTime=0;layer.outPoint=4;parts.push(layer)}
        c.time=2;
      }
      if(i===2){
        var cuts=[];
        for(var j=0;j<parts.length;j++){
          var first=parts[j],next=first.duplicate();
          first.name='Shot 0'+(j*2+1);next.name='Shot 0'+(j*2+2);
          first.outPoint=2;next.inPoint=2;
          first.label=9+j*2;next.label=10+j*2;cuts.push(first);cuts.push(next)
        }
        parts=cuts;
      }
      if(i===3){for(var j=0;j<4;j++){var scene=c.layer(4-j);scene.startTime+=j*2-scene.inPoint;scene.outPoint=j*2+2}c.time=2}
      if(i===4){var adj=c.layers.addSolid([1,1,1],"Adjustment Layer 1",1280,720,1,8);adj.adjustmentLayer=true;adj.label=5;adj.selected=true}
      if(i===5){var cam=c.layers.addCamera("Camera 1",[640,360]);cam.selected=true}
      if(i===6){var n=c.layers.addNull(8);n.selected=true}
      if(i===7){var titleLayer=title("400X");titleLayer.selected=true}
      app.project.save(projectFile);
      log("take"+i);
      if(idx<8)app.scheduleTask("kwvStep("+ (idx+1) +")",3300,false)
    }catch(e){log("phase "+i+" "+e.toString()+" line "+e.line)}
  }
  $.global.kwvStep=phase;
  app.scheduleTask("kwvStep(0)",2100,false)
 }catch(e){log(e.toString()+" line "+e.line)}
};
app.scheduleTask("kwvStart()",6400,false);