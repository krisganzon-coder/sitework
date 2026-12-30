const {app,BrowserWindow,Menu,shell}=require('electron');
const path=require('path');
function createWindow(){
  const w=new BrowserWindow({width:1100,height:850,minWidth:360,backgroundColor:'#eef1ec',title:'Sitework',icon:path.join(__dirname,'dist','icon-512.png'),webPreferences:{contextIsolation:true,sandbox:true}});
  if(process.platform!=='darwin')Menu.setApplicationMenu(null);
  w.webContents.on('before-input-event',(e,i)=>{if((i.control||i.meta)&&i.key.toLowerCase()==='p'&&i.type==='keyDown'){e.preventDefault();w.webContents.print()}});
  w.loadFile(path.join(__dirname,'dist','index.html'));
  w.webContents.setWindowOpenHandler(({url})=>{shell.openExternal(url);return{action:'deny'}});
}
app.whenReady().then(()=>{createWindow();app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length)createWindow()})});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});
