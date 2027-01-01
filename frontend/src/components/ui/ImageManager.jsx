'use client';

import { useRef, useState } from 'react';
import { ImageOff, Link2, Plus, Trash2, Upload, X } from 'lucide-react';
import { Button, EmptyState } from './primitives';
import { ocpiLabel } from '@/lib/ocpi';

/**
 * Photo gallery editor.
 *
 * Two sources, deliberately distinguished:
 *   - uploaded files, which live on this server and are deleted through the API
 *   - linked URLs, which point at images hosted elsewhere
 *
 * Images synced from a partner feed are shown read-only: the next sync replaces
 * them, so letting a host edit one would quietly discard their work.
 */
export function ImageManager({
    images = [],
    onChange,
    onUpload,
    onDelete,
    uploading = false,
    categories = [],
    locked = false,
    uploadLabel = 'Add photos from your device',
    emptyText = 'No photos yet. Drivers use these to find the bays on arrival.'
}) {
    const fileInputRef = useRef(null);
    const [lightbox, setLightbox] = useState(null);
    const [dragging, setDragging] = useState(false);

    const handleFiles = (fileList) => {
        const files = Array.from(fileList || []);
        if (files.length > 0) onUpload?.(files);
    };

    const updateImage = (index, patch) => {
        onChange?.(images.map((img, i) => (i === index ? { ...img, ...patch } : img)));
    };

    const addLinkedImage = () => {
        onChange?.([...images, { url: '', category: categories[0] || 'LOCATION', type: 'jpeg' }]);
    };

    const removeImage = (index) => {
        const image = images[index];
        if (image?.id && onDelete) {
            onDelete(image);
            return;
        }
        onChange?.(images.filter((_, i) => i !== index));
    };

    return (
        <div className="space-y-4">
            {!locked && onUpload && (
                <div
                    onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                        e.preventDefault();
                        setDragging(false);
                        handleFiles(e.dataTransfer.files);
                    }}
                    onClick={() => !uploading && fileInputRef.current?.click()}
                    className={[
                        'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors',
                        dragging ? 'border-brand-500 bg-brand-50' : 'border-ink-300 bg-ink-50/60 hover:border-brand-400 hover:bg-brand-50/40',
                        uploading ? 'cursor-wait opacity-70' : ''
                    ].join(' ')}
                >
                    <Upload size={20} className="text-brand-600" />
                    <p className="text-sm font-medium text-ink-800">
                        {uploading ? 'Uploading…' : uploadLabel}
                    </p>
                    <p className="text-xs text-ink-500">
                        Drag and drop, or click to browse. JPEG or PNG, up to 5&nbsp;MB each, 5 at a time.
                    </p>
                    <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept="image/*"
                        className="hidden"
                        disabled={uploading}
                        onChange={(e) => {
                            handleFiles(e.target.files);
                            e.target.value = '';
                        }}
                    />
                </div>
            )}

            {images.length === 0 ? (
                <EmptyState icon={ImageOff} title="No photos" description={emptyText} />
            ) : (
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {images.map((image, index) => (
                        <li
                            key={image.id ?? `${image.url}-${index}`}
                            className="overflow-hidden rounded-xl border border-ink-200 bg-white"
                        >
                            <Thumbnail url={image.url} onOpen={() => image.url && setLightbox(image.url)} />

                            <div className="space-y-2 p-3">
                                {image.isSynced ? (
                                    <p className="field-hint">
                                        Synced from your data feed. It will be replaced on the next sync, so it
                                        can&apos;t be edited here.
                                    </p>
                                ) : (
                                    <>
                                        {!image.id && (
                                            <div className="relative">
                                                <Link2 size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-400" />
                                                <input
                                                    type="url"
                                                    className="input pl-8 text-xs"
                                                    placeholder="https://example.com/photo.jpg"
                                                    value={image.url || ''}
                                                    disabled={locked}
                                                    onChange={(e) => updateImage(index, { url: e.target.value })}
                                                />
                                            </div>
                                        )}

                                        {categories.length > 0 && (
                                            <select
                                                className="select text-xs"
                                                value={image.category || ''}
                                                disabled={locked}
                                                onChange={(e) => updateImage(index, { category: e.target.value })}
                                            >
                                                {categories.map((category) => (
                                                    <option key={category} value={category}>
                                                        {ocpiLabel(category)}
                                                    </option>
                                                ))}
                                            </select>
                                        )}
                                    </>
                                )}

                                {!locked && !image.isSynced && (
                                    <Button
                                        type="button"
                                        variant="dangerGhost"
                                        size="sm"
                                        icon={Trash2}
                                        onClick={() => removeImage(index)}
                                        className="w-full"
                                    >
                                        Remove
                                    </Button>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}

            {!locked && onChange && (
                <Button type="button" variant="secondary" size="sm" icon={Plus} onClick={addLinkedImage}>
                    Link an image hosted elsewhere
                </Button>
            )}

            {lightbox && (
                <div
                    className="fixed inset-0 z-[150] flex items-center justify-center bg-ink-950/80 p-6 backdrop-blur-sm"
                    onClick={() => setLightbox(null)}
                >
                    <div className="relative max-w-4xl" onClick={(e) => e.stopPropagation()}>
                        <img src={lightbox} alt="" className="max-h-[82vh] w-auto rounded-xl object-contain shadow-2xl" />
                        <button
                            type="button"
                            onClick={() => setLightbox(null)}
                            className="absolute -right-3 -top-3 cursor-pointer rounded-full bg-white p-2 text-ink-700 shadow-lg hover:bg-ink-100"
                            aria-label="Close"
                        >
                            <X size={16} strokeWidth={2.5} />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

function Thumbnail({ url, onOpen }) {
    const [broken, setBroken] = useState(false);

    if (!url || broken) {
        return (
            <div className="flex aspect-[16/10] items-center justify-center bg-ink-100 text-ink-300">
                <ImageOff size={22} />
            </div>
        );
    }

    return (
        <button
            type="button"
            onClick={onOpen}
            className="block aspect-[16/10] w-full cursor-zoom-in overflow-hidden bg-ink-100"
            title="View full size"
        >
            <img
                src={url}
                alt=""
                className="h-full w-full object-cover transition-transform hover:scale-[1.03]"
                onError={() => setBroken(true)}
            />
        </button>
    );
}
