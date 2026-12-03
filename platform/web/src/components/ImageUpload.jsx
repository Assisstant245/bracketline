import { useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { uploadImage } from '../lib/api';
import { Avatar, Button, cx } from './ui';

/** Pick an image, upload it, hand the URL back. shape: 'banner' (wide) or 'logo' (square). */
export default function ImageUpload({ label, value, onChange, shape = 'logo', name = '' }) {
  const input = useRef();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const pick = async e => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!/^image\/(png|jpe?g|webp|gif)$/.test(f.type)) return setErr('Use a PNG, JPG, WebP or GIF image.');
    if (f.size > 2.5 * 1024 * 1024) return setErr('The image must be smaller than 2.5 MB.');
    setErr(''); setBusy(true);
    try { onChange(await uploadImage(f)); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold text-ink">{label}</p>
      <div className="flex items-center gap-4">
        {shape === 'banner'
          ? <div className={cx('relative h-24 w-48 shrink-0 overflow-hidden rounded-xl border border-dashed border-slate-300 bg-slate-50', !value && 'flex items-center justify-center text-slate-400')}>
              {value ? <img src={value} alt="Banner preview" className="h-full w-full object-cover" /> : <ImagePlus className="h-6 w-6" />}
            </div>
          : <Avatar name={name || label} src={value} size="xl" />}
        <div className="space-y-2">
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" onChange={pick} aria-label={label} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon={ImagePlus} loading={busy} onClick={() => input.current.click()}>{value ? 'Change' : 'Upload'}</Button>
            {value && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => onChange(null)}>Remove</Button>}
          </div>
          <p className="text-xs text-muted">PNG, JPG, WebP or GIF up to 2.5 MB</p>
          {err && <p role="alert" className="text-xs font-medium text-live">{err}</p>}
        </div>
      </div>
    </div>
  );
}
