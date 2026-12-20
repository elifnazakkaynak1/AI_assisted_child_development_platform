
import { useEffect, useRef, useState } from 'react';

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp'
];

export default function DocumentsSection({ childId, token }) {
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
                    <div style={{ display: 'flex', gap: '14px' }}>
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
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
