
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp'
];

function SharingEditor({ childId, token, doc, onClose, onSaved, buttonStyle }) {
  const [specialists, setSpecialists] = useState(null);
  const [selected, setSelected] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const editorRef = useRef(null);
  const url = `/api/documents/${childId}/${doc.id}/sharing`;

  useEffect(() => {
    editorRef.current?.scrollIntoView({ block: 'nearest' });
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal
        });
        if (!response.ok) throw new Error('Paylaşım ayarları alınamadı.');
        const data = await response.json();
        setSpecialists(data.specialists);
        setSelected(data.specialists.filter(s => s.shared).map(s => s.id));
      } catch (err) {
        if (!controller.signal.aborted) setError('Paylaşım ayarları alınamadı.');
      }
    }
    load();
    return () => controller.abort();
  }, [url, token]);

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const response = await fetch(url, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ specialistIds: selected })
      });
      if (!response.ok) throw new Error('Paylaşım kaydedilemedi. Bağlı uzmanları kontrol edip tekrar deneyin.');
      onSaved();
    } catch (err) {
      setError(err.message || 'Paylaşım kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form ref={editorRef} onSubmit={save} style={{ padding: '16px', marginTop: '16px', backgroundColor: '#f0f7f4', border: '1px solid #dce6e0', borderRadius: '10px' }}>
      <h3 style={{ marginTop: 0, color: '#134e4a', fontSize: '1rem', overflowWrap: 'anywhere' }}>
        Belge paylaşımı: {doc.originalName}
      </h3>
      <p style={{ color: '#57534e' }}>Bu belgeyi görebilecek uzmanları seçin. Seçim yapmazsanız belge yalnızca ebeveynlere görünür.</p>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {specialists === null ? (
        !error && <p role="status">Paylaşım ayarları yükleniyor...</p>
      ) : specialists.length === 0 ? (
        <p>Bu çocuğa bağlı uzman bulunmuyor.</p>
      ) : (
        <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: '0 0 16px' }}>
          <legend style={{ fontWeight: 600, color: '#344941', marginBottom: '8px' }}>Bağlı uzmanlar</legend>
          {specialists.map(s => (
            <label key={s.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '8px 0', color: '#344941' }}>
              <input type="checkbox" checked={selected.includes(s.id)}
                onChange={event => setSelected(ids => event.target.checked ? [...ids, s.id] : ids.filter(id => id !== s.id))} />
              <span>{s.name}{s.type === 'teacher' ? ' (Öğretmen)' : s.type === 'psychologist' ? ' (Psikolog)' : ''}<small style={{ display: 'block', color: '#57534e' }}>{s.email}</small></span>
            </label>
          ))}
        </fieldset>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
        <button type="submit" disabled={saving || specialists === null} style={{ ...buttonStyle, opacity: saving || specialists === null ? 0.6 : 1 }}>
          {saving ? 'Kaydediliyor...' : 'Paylaşımı Kaydet'}
        </button>
        <button type="button" onClick={onClose} disabled={saving}
          style={{ ...buttonStyle, backgroundColor: '#fff', color: '#115e59', border: '1px solid #115e59' }}>
          Vazgeç
        </button>
      </div>
    </form>
  );
}

export default function DocumentsSection({ childId, token }) {
  const { user } = useAuth();
  const canShare = user?.role === 'parent';
  const [sharingDocument, setSharingDocument] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!childId || !token) return;

    const controller = new AbortController();

    async function loadDocuments() {
      setLoading(true);
      setError('');
      setDocuments([]);

      try {
        const response = await fetch(`/api/documents/${childId}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || 'Belgeler yüklenemedi.');
        }

        if (!Array.isArray(data)) {
          throw new Error('Geçersiz belge listesi.');
        }

        if (!controller.signal.aborted) setDocuments(data);
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err.message || 'Belgeler yüklenemedi.');
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadDocuments();

    return () => controller.abort();
  }, [childId, token, refreshKey]);

  async function handleUpload(event) {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (!file) {
      setError('Lütfen bir dosya seçin.');
      return;
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      setError('Yalnızca PDF ve görsel dosyaları yüklenebilir.');
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      setError('Dosya boyutu en fazla 5 MB olabilir.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);

    setUploading(true);

    try {
      const response = await fetch(`/api/documents/${childId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Dosya yüklenemedi.');
      }

      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setSuccess('Belge başarıyla yüklendi.');
      setRefreshKey(value => value + 1);
    } catch (err) {
      setError(err.message || 'Dosya yüklenemedi.');
    } finally {
      setUploading(false);
    }
  }

  async function handleDocument(doc, preview) {
    setError('');

    // Open the tab before fetch, so popup blockers do not stop preview.
    const previewTab = preview ? window.open('', '_blank') : null;

    if (preview && !previewTab) {
      setError('Görüntüleme için açılır pencerelere izin verin.');
      return;
    }

    try {
      const response = await fetch(
        `/api/documents/${childId}/${doc.id}/download`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'Belge açılamadı.');
      }

      const blob = await response.blob();
      const fileBlob = new Blob([blob], {
        type: doc.mimeType || blob.type
      });
      const url = URL.createObjectURL(fileBlob);

      if (preview) {
        previewTab.location.href = url;
      } else {
        const link = document.createElement('a');
        link.href = url;
        link.download = doc.originalName;
        document.body.appendChild(link);
        link.click();
        link.remove();
      }

      // Allow the browser time to open or save the file.
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      if (previewTab && !previewTab.closed) previewTab.close();
      setError(err.message || 'Belge işlemi başarısız.');
    }
  }

  const cardStyle = {
    marginTop: '24px',
    padding: '24px',
    backgroundColor: '#ffffff',
    border: '1px solid #dce6e0',
    borderRadius: '10px'
  };

  const buttonStyle = {
    padding: '9px 14px',
    backgroundColor: '#115e59',
    color: '#ffffff',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    fontWeight: 600
  };

  return (
    <section style={cardStyle}>
      <h2 style={{ color: '#134e4a', fontSize: '1.2rem', marginTop: 0 }}>
        Belgeler
      </h2>

      <p style={{ color: '#57534e' }}>
        PDF veya görsel dosyası yükleyebilir, belgeleri görüntüleyebilir
        ve indirebilirsiniz.
      </p>
      {canShare && (
        <p style={{ color: '#57534e' }}>Yeni yüklediğiniz belgeleri uzmanlarla paylaşmak için ilgili belgenin paylaşım ayarlarını düzenleyin.</p>
      )}

      <form
        onSubmit={handleUpload}
        style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}
      >
        <input
          ref={fileInputRef}
          type="file"
          aria-label="Belge seç"
          accept=".pdf,.png,.jpg,.jpeg,.gif,.webp"
          onChange={event => {
            setFile(event.target.files[0] || null);
            setError('');
            setSuccess('');
          }}
        />

        <button type="submit" disabled={uploading} style={buttonStyle}>
          {uploading ? 'Yükleniyor...' : 'Belge Yükle'}
        </button>
      </form>

      {error && (
        <p role="alert" style={{ color: '#b42318' }}>{error}</p>
      )}

      {success && (
        <p role="status" style={{ color: '#166534' }}>{success}</p>
      )}

      {loading ? (
        <p>Belgeler yükleniyor...</p>
      ) : documents.length === 0 ? (
        <p style={{ color: '#57534e' }}>Henüz yüklenmiş belge yok.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #dce6e0', color: '#134e4a' }}>
                <th style={{ padding: '12px 8px' }}>Belge Adı</th>
                <th style={{ padding: '12px 8px' }}>Tür</th>
                <th style={{ padding: '12px 8px' }}>Yükleyen</th>
                <th style={{ padding: '12px 8px' }}>Tarih</th>
                <th style={{ padding: '12px 8px' }}>Boyut</th>
                <th style={{ padding: '12px 8px' }}>İşlemler</th>
              </tr>
            </thead>
            <tbody>
              {documents.map(doc => (
                <tr key={doc.id} style={{ borderBottom: '1px solid #e7e5e4' }}>
                  <td style={{ padding: '12px 8px', overflowWrap: 'anywhere' }}>
                    {doc.originalName}
                  </td>
                  <td style={{ padding: '12px 8px' }}>
                      {doc.mimeType === 'application/pdf'
                        ? 'PDF'
                        : doc.mimeType?.split('/')[1]?.toUpperCase() || '—'}
                    </td>

                    <td style={{ padding: '12px 8px' }}>
                      {doc.uploadedByName || '—'}
                    </td>

                    <td style={{ padding: '12px 8px', whiteSpace: 'nowrap' }}>
                      {doc.uploadedAt
                        ? `${doc.uploadedAt.slice(8, 10)}.${doc.uploadedAt.slice(5, 7)}.${doc.uploadedAt.slice(0, 4)}`
                        : '—'}
                    </td>
                  <td style={{ padding: '12px 8px', whiteSpace: 'nowrap' }}>
                    {(doc.fileSize / 1024).toFixed(1)} KB
                  </td>
                  <td style={{ padding: '12px 8px' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px' }}>
                      <button
                        type="button"
                        onClick={() => handleDocument(doc, true)}
                        style={{ border: 'none', background: 'none', color: '#115e59', cursor: 'pointer', padding: 0 }}
                      >
                        Görüntüle
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDocument(doc, false)}
                        style={{ border: 'none', background: 'none', color: '#115e59', cursor: 'pointer', padding: 0 }}
                      >
                        İndir
                      </button>
                      {canShare && (
                        <button
                          type="button"
                          onClick={() => { setSuccess(''); setSharingDocument(doc); }}
                          style={{ border: 'none', background: 'none', color: '#115e59', cursor: 'pointer', padding: 0 }}
                        >
                          Paylaşımı düzenle
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canShare && sharingDocument && (
        <SharingEditor key={`${childId}-${sharingDocument.id}`} childId={childId} token={token}
          doc={sharingDocument} buttonStyle={buttonStyle}
          onClose={() => setSharingDocument(null)}
          onSaved={() => {
            setSharingDocument(null);
            setSuccess('Belge paylaşımı kaydedildi.');
          }}
        />
      )}
    </section>
  );
}
