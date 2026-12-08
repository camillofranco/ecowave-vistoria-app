import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,act} from '@testing-library/react';
import CameraInput from '../src/components/CameraInput';
const camera=vi.hoisted(()=>({getPhoto:vi.fn()}));
vi.mock('@capacitor/camera',()=>({Camera:camera,CameraResultType:{DataUrl:'dataUrl'},CameraSource:{Camera:'CAMERA'}}));
afterEach(()=>{cleanup();camera.getPhoto.mockReset();});
describe('captura atrasada',()=>{
 it('não emite foto após desmontar/trocar vistoria',async()=>{
  let finish!:(x:{dataUrl:string})=>void;camera.getPhoto.mockReturnValue(new Promise(r=>finish=r));const save=vi.fn();const {unmount}=render(<CameraInput label="Foto" onPhotoTaken={save}/>);
  fireEvent.click(screen.getByText('Toque para tirar foto'));unmount();await act(async()=>finish({dataUrl:'data:image/png;base64,old'}));expect(save).not.toHaveBeenCalled();
 });
 it('atualiza preview com rascunho recuperado e invalida captura antiga',async()=>{
  let finish!:(x:{dataUrl:string})=>void;camera.getPhoto.mockReturnValue(new Promise(r=>finish=r));const save=vi.fn();const {rerender}=render(<CameraInput label="Foto" onPhotoTaken={save}/>);
  fireEvent.click(screen.getByText('Toque para tirar foto'));rerender(<CameraInput label="Foto" onPhotoTaken={save} initialValue="data:image/png;base64,new"/>);
  await act(async()=>finish({dataUrl:'data:image/png;base64,old'}));expect(save).not.toHaveBeenCalled();expect(screen.getByAltText('Preview')).toHaveAttribute('src','data:image/png;base64,new');
 });
});
