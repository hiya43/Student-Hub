import React, { useState } from 'react';
import { X, Upload, Image as ImageIcon, AlertCircle } from 'lucide-react';
import api from '../../api/client';

const CATEGORIES = [
  'Calculators',
  'Lab coats',
  'Engineering equipment',
  'Books',
  'Electronics',
  'Stationery',
  'Other',
];

const CONDITIONS = ['Brand New', 'Like New', 'Gently Used', 'Heavily Used'];

export default function SellItemModal({ open, onClose, onCreated, showToast }) {
  const [formData, setFormData] = useState({
    title: '',
    category: 'Calculators',
    condition: 'Gently Used',
    price: '',
    description: '',
    additionalInfo: '',
  });
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [filePreviews, setFilePreviews] = useState([]);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleFileChange = (e) => {
    setError('');
    const files = Array.from(e.target.files || []).slice(0, 3);
    for (const f of files) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) {
        setError('Only JPEG, PNG, and WebP images are supported.');
        return;
      }
      if (f.size > 5 * 1024 * 1024) {
        setError(`"${f.name}" exceeds the 5 MB per-image limit.`);
        return;
      }
    }
    setSelectedFiles(files);
    setFilePreviews(files.map((file) => URL.createObjectURL(file)));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!formData.title.trim() || !formData.description.trim() || formData.price === '') {
      setError('Title, description, and price in INR are required.');
      return;
    }
    if (Number(formData.price) < 0 || Number.isNaN(Number(formData.price))) {
      setError('Please enter a valid price (0 or greater).');
      return;
    }
    if (selectedFiles.length === 0) {
      setError('Please upload at least 1 product image (JPEG, PNG, or WebP).');
      return;
    }

    setSubmitting(true);
    setUploadProgress(0);
    try {
      const payload = new FormData();
      Object.entries(formData).forEach(([k, v]) => payload.append(k, v));
      selectedFiles.forEach((file) => payload.append('images', file));

      await api.post('/marketplace', payload, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (evt.total) {
            setUploadProgress(Math.round((evt.loaded * 100) / evt.total));
          }
        },
      });

      showToast('Listing published to the campus marketplace!', 'success');
      setFormData({
        title: '',
        category: 'Calculators',
        condition: 'Gently Used',
        price: '',
        description: '',
        additionalInfo: '',
      });
      setSelectedFiles([]);
      setFilePreviews([]);
      setUploadProgress(0);
      onCreated();
      onClose();
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to publish listing.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="sell-item-title">
      <div className="modal-card" style={{ maxWidth: '640px' }}>
        <div className="modal-header">
          <div>
            <h3 id="sell-item-title">Sell an Item</h3>
            <p className="text-muted" style={{ fontSize: '0.82rem', marginTop: '2px' }}>
              List campus essentials safely. Private chat opens only after you accept a buyer request.
            </p>
          </div>
          <button type="button" className="btn btn-ghost btn-icon" aria-label="Close modal" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="alert alert-error mb-md" role="alert">
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-md">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
            <div>
              <label className="form-label" htmlFor="sell-title">Item Title *</label>
              <input
                id="sell-title"
                type="text"
                className="input"
                placeholder="e.g. Casio fx-991EX Calculator"
                maxLength={150}
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                required
              />
            </div>

            <div>
              <label className="form-label" htmlFor="sell-price">Price (INR ₹) *</label>
              <input
                id="sell-price"
                type="number"
                className="input"
                min="0"
                step="1"
                placeholder="e.g. 550"
                value={formData.price}
                onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                required
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
            <div>
              <label className="form-label" htmlFor="sell-category">Category *</label>
              <select
                id="sell-category"
                className="select"
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="form-label" htmlFor="sell-condition">Condition *</label>
              <select
                id="sell-condition"
                className="select"
                value={formData.condition}
                onChange={(e) => setFormData({ ...formData, condition: e.target.value })}
              >
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="form-label" htmlFor="sell-desc">Description *</label>
            <textarea
              id="sell-desc"
              className="textarea"
              rows={3}
              maxLength={2000}
              placeholder="Describe condition, included accessories, usage history..."
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              required
            />
          </div>

          <div>
            <label className="form-label" htmlFor="sell-extra">Additional Notes (Optional)</label>
            <input
              id="sell-extra"
              type="text"
              className="input"
              maxLength={1000}
              placeholder="e.g. Available near Main Block after 4 PM"
              value={formData.additionalInfo}
              onChange={(e) => setFormData({ ...formData, additionalInfo: e.target.value })}
            />
          </div>

          <div>
            <label className="form-label" htmlFor="sell-images">
              Product Images * (1–3 images: JPEG, PNG, WebP • max 5 MB each)
            </label>
            <label
              htmlFor="sell-images"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                padding: '18px',
                border: '1px dashed var(--border-color)',
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-secondary)',
                cursor: 'pointer',
              }}
            >
              <Upload size={20} color="var(--accent-secondary)" />
              <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>
                {selectedFiles.length > 0
                  ? `${selectedFiles.length} image${selectedFiles.length > 1 ? 's' : ''} selected`
                  : 'Click to select product photos'}
              </span>
              <input
                id="sell-images"
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />
            </label>

            {filePreviews.length > 0 && (
              <div className="flex gap-sm flex-wrap mt-sm">
                {filePreviews.map((src, idx) => (
                  <div
                    key={idx}
                    style={{
                      width: '68px',
                      height: '68px',
                      borderRadius: '8px',
                      border: '1px solid var(--border-color)',
                      overflow: 'hidden',
                      position: 'relative',
                    }}
                  >
                    <img src={src} alt={`Preview ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  </div>
                ))}
              </div>
            )}
          </div>

          {submitting && uploadProgress > 0 && (
            <div>
              <div className="flex justify-between text-muted" style={{ fontSize: '0.76rem', marginBottom: '4px' }}>
                <span>Uploading images…</span>
                <span>{uploadProgress}%</span>
              </div>
              <div style={{ height: '6px', background: 'var(--bg-secondary)', borderRadius: '999px', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${uploadProgress}%`,
                    height: '100%',
                    background: 'var(--accent-primary)',
                    transition: 'width 0.15s ease',
                  }}
                />
              </div>
            </div>
          )}

          <div className="flex justify-between gap-sm mt-sm" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <ImageIcon size={16} />
              {submitting ? 'Publishing…' : 'Publish Listing'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
