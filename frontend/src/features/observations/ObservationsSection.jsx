import { useEffect, useState } from 'react';

const SPECIALIST_TYPE_LABELS = {
  teacher: 'Öğretmen',
  psychologist: 'Psikolog',
  coach: 'Koç',
  therapist: 'Terapist'
};

function toIsoDate(value) {
  if (!/^\d{2}\.\d{2}\.\d{4}$/.test(value.trim())) {
    return null;
  }

  const [day, month, year] = value.trim().split('.').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatDisplayDate(value) {
  if (!value) return '';

  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : String(value);
}

export default function ObservationsSection({ childId, token, user }) {
  const [observations, setObservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const [obsDate, setObsDate] = useState('');
  const [content, setContent] = useState('');
  const [formError, setFormError] = useState('');
  const [formMessage, setFormMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editDate, setEditDate] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [openHistoryId, setOpenHistoryId] = useState(null);
  const [historyByObsId, setHistoryByObsId] = useState({});
  const [loadingHistoryId, setLoadingHistoryId] = useState(null);
  const [historyError, setHistoryError] = useState('');

  const role = user?.role;
  const isSpecialist = role === 'specialist';
  const isAllowedRole = role === 'parent' || isSpecialist;

  useEffect(() => {
    if (!isAllowedRole || childId == null || !token) {
      return;
    }

    const controller = new AbortController();

    async function loadObservations() {
      setLoading(true);
      setLoadError('');

      try {
        const response = await fetch(`/api/children/${childId}/observations`, {
          headers: {
            Authorization: `Bearer ${token}`
          },
          signal: controller.signal
        });

        if (!response.ok) {
          if (response.status === 401) {
            throw new Error('Oturum geçersiz. Yeniden giriş yapın.');
          }
          if (response.status === 403) {
            throw new Error('Bu çocuğun gözlemlerini görüntüleme yetkiniz yok.');
          }
          throw new Error(`Gözlemler alınamadı (HTTP ${response.status}).`);
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
          throw new Error('Geçersiz gözlem listesi.');
        }

        if (!controller.signal.aborted) {
          setObservations(data);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setLoadError(err.message || 'Gözlemler yüklenemedi.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadObservations();

    return () => controller.abort();
  }, [childId, token, isAllowedRole, refreshKey]);

  if (!isAllowedRole || childId == null || !token) {
    return null;
  }
  async function handleAddSubmit(event) {
    event.preventDefault();
    setFormError('');
    setFormMessage('');

    if (!obsDate.trim() || !content.trim()) {
      setFormError('Lütfen tarih ve gözlem metnini doldurun.');
      return;
    }

    const isoDate = toIsoDate(obsDate);

    if (!isoDate) {
      setFormError('Geçerli bir tarih girin (GG.AA.YYYY).');
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch(`/api/children/${childId}/observations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          date: isoDate,
          content: content.trim()
        })
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 403) {
          throw new Error('Bu çocuk için gözlem ekleme yetkiniz yok.');
        }
        throw new Error(data.error || `Gözlem eklenemedi (HTTP ${response.status}).`);
      }

      setObsDate('');
      setContent('');
      setFormMessage('Gözlem başarıyla kaydedildi.');
      setRefreshKey((prev) => prev + 1);
    } catch (err) {
      setFormError(err.message || 'Gözlem eklenemedi.');
    } finally {
      setSubmitting(false);
    }
  }

  function startEditing(obs) {
    setEditingId(obs.id);
    setEditDate(formatDisplayDate(obs.observation_date));
    setEditContent(obs.content);
    setEditError('');
  }

  function cancelEditing() {
    setEditingId(null);
    setEditDate('');
    setEditContent('');
    setEditError('');
  }

  async function handleEditSave(observationId) {
    setEditError('');

    if (!editDate.trim() || !editContent.trim()) {
      setEditError('Tarih ve gözlem metni boş bırakılamaz.');
      return;
    }

    const isoDate = toIsoDate(editDate);

    if (!isoDate) {
      setEditError('Geçerli bir tarih girin (GG.AA.YYYY).');
      return;
    }

    setSavingEdit(true);

    try {
      const response = await fetch(`/api/observations/${observationId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          date: isoDate,
          content: editContent.trim()
        })
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 403) {
          throw new Error('Yalnızca kendi yazdığınız gözlemleri düzenleyebilirsiniz.');
        }
        throw new Error(data.error || `Gözlem güncellenemedi (HTTP ${response.status}).`);
      }

      setObservations((prev) =>
        prev.map((item) => (item.id === observationId ? data : item))
      );

      setHistoryByObsId((prev) => {
        const next = { ...prev };
        delete next[observationId];
        return next;
      });

      cancelEditing();
    } catch (err) {
      setEditError(err.message || 'Gözlem güncellenemedi.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleToggleHistory(observationId) {
    if (openHistoryId === observationId) {
      setOpenHistoryId(null);
      setHistoryError('');
      return;
    }

    setOpenHistoryId(observationId);
    setHistoryError('');
    setLoadingHistoryId(observationId);

    try {
      const response = await fetch(`/api/observations/${observationId}/history`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || `Düzenleme geçmişi alınamadı (HTTP ${response.status}).`);
      }

      setHistoryByObsId((prev) => ({ ...prev, [observationId]: data }));
    } catch (err) {
      setHistoryError(err.message || 'Düzenleme geçmişi yüklenemedi.');
    } finally {
      setLoadingHistoryId(null);
    }
  }

  const inputStyle = {
    display: 'block',
    width: '100%',
    boxSizing: 'border-box',
    marginTop: '6px',
    padding: '10px',
    border: '1px solid #d6e4dc',
    borderRadius: '8px',
    backgroundColor: '#ffffff',
    color: '#344941'
  };

  return (
    <section
      style={{
        marginTop: '28px',
        padding: '24px',
        backgroundColor: '#ffffff',
        border: '1px solid #e7e5e4',
        borderRadius: '12px'
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
          flexWrap: 'wrap'
        }}
      >
        <h2 style={{ color: '#134e4a', margin: 0 }}>
          Uzman Gözlemleri
        </h2>

        <button
          type="button"
          onClick={() => setRefreshKey((prev) => prev + 1)}
          disabled={loading}
          style={{
            padding: '9px 16px',
            border: '1px solid #115e59',
            borderRadius: '8px',
            backgroundColor: '#ffffff',
            color: '#115e59',
            fontWeight: 600,
            cursor: loading ? 'wait' : 'pointer'
          }}
        >
          Gözlemleri Yenile
        </button>
      </div>

      <p style={{ color: '#57534e' }}>
        {isSpecialist
          ? 'Çocuğa ait gelişim gözlemlerini ekleyebilir ve kendi yazdığınız kayıtları düzenleyebilirsiniz.'
          : 'Bağlı uzmanların paylaştığı gelişim gözlemlerini tarih sırasıyla görüntüleyebilirsiniz.'}
      </p>

      {isSpecialist && (
        <form
          onSubmit={handleAddSubmit}
          noValidate
          style={{
            display: 'grid',
            gap: '14px',
            maxWidth: '520px',
            padding: '18px',
            marginBottom: '24px',
            backgroundColor: '#f8faf9',
            border: '1px solid #dce6e0',
            borderRadius: '10px'
          }}
        >
          <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#134e4a' }}>
            Yeni Gözlem Ekle
          </h3>

          <label style={{ color: '#344941', fontWeight: 500 }}>
            Gözlem Tarihi (GG.AA.YYYY) *
            <input
              type="text"
              inputMode="numeric"
              value={obsDate}
              onChange={(e) => setObsDate(e.target.value)}
              placeholder="Örn. 15.11.2026"
              maxLength={10}
              disabled={submitting}
              style={inputStyle}
            />
          </label>

          <label style={{ color: '#344941', fontWeight: 500 }}>
            Gözlem Metni *
            <textarea
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Çocuğun etkinlik katılımı, dikkati veya gelişimiyle ilgili gözleminizi yazın..."
              disabled={submitting}
              style={inputStyle}
            />
          </label>

          {formError && (
            <p role="alert" style={{ color: '#991b1b', margin: 0 }}>
              {formError}
            </p>
          )}

          {formMessage && (
            <p role="status" style={{ color: '#115e59', margin: 0 }}>
              {formMessage}
            </p>
          )}

          <div>
            <button
              type="submit"
              disabled={submitting}
              style={{
                padding: '11px 18px',
                border: 'none',
                borderRadius: '8px',
                backgroundColor: '#115e59',
                color: '#ffffff',
                fontWeight: 600,
                cursor: submitting ? 'wait' : 'pointer'
              }}
            >
              {submitting ? 'Kaydediliyor...' : 'Gözlemi Kaydet'}
            </button>
          </div>
        </form>
      )}
      {loading && <p style={{ color: '#57534e' }}>Gözlemler yükleniyor...</p>}

      {loadError && (
        <p role="alert" style={{ color: '#991b1b' }}>
          {loadError}
        </p>
      )}

      {!loading && !loadError && observations.length === 0 && (
        <p style={{ color: '#57534e' }}>
          Bu çocuk için henüz kayıtlı bir gözlem bulunmuyor.
        </p>
      )}

      {!loading && !loadError && observations.length > 0 && (
        <div style={{ display: 'grid', gap: '16px', marginTop: '16px' }}>
          {observations.map((obs) => {
            const isAuthor = isSpecialist && obs.specialist_id === user?.id;
            const isEditing = editingId === obs.id;
            const roleLabel =
              SPECIALIST_TYPE_LABELS[obs.specialist_type] || obs.specialist_type;

            return (
              <article
                key={obs.id}
                style={{
                  padding: '18px 20px',
                  border: '1px solid #dce6e0',
                  borderRadius: '10px',
                  backgroundColor: '#fafaf9'
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                    flexWrap: 'wrap',
                    marginBottom: '10px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <strong style={{ color: '#134e4a' }}>
                      {obs.specialist_name}
                    </strong>

                    {roleLabel && (
                      <span
                        style={{
                          padding: '2px 10px',
                          borderRadius: '999px',
                          backgroundColor: '#e7f4f1',
                          color: '#115e59',
                          fontSize: '0.82rem',
                          fontWeight: 600
                        }}
                      >
                        {roleLabel}
                      </span>
                    )}

                    {Boolean(obs.is_edited) && (
                      <span
                        style={{
                          padding: '2px 9px',
                          borderRadius: '999px',
                          backgroundColor: '#fef3c7',
                          color: '#92400e',
                          border: '1px solid #fde68a',
                          fontSize: '0.78rem',
                          fontWeight: 600
                        }}
                      >
                        Düzenlenmiş
                      </span>
                    )}
                  </div>

                  <span style={{ color: '#57534e', fontSize: '0.9rem', fontWeight: 500 }}>
                    {formatDisplayDate(obs.observation_date)}
                  </span>
                </div>

                {isEditing ? (
                  <div style={{ display: 'grid', gap: '12px', marginTop: '10px' }}>
                    <label style={{ color: '#344941', fontWeight: 500 }}>
                      Tarih (GG.AA.YYYY)
                      <input
                        type="text"
                        inputMode="numeric"
                        value={editDate}
                        onChange={(e) => setEditDate(e.target.value)}
                        maxLength={10}
                        disabled={savingEdit}
                        style={inputStyle}
                      />
                    </label>

                    <label style={{ color: '#344941', fontWeight: 500 }}>
                      Gözlem Metni
                      <textarea
                        rows={3}
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        disabled={savingEdit}
                        style={inputStyle}
                      />
                    </label>

                    {editError && (
                      <p role="alert" style={{ color: '#991b1b', margin: 0 }}>
                        {editError}
                      </p>
                    )}

                    <div style={{ display: 'flex', gap: '10px' }}>
                      <button
                        type="button"
                        onClick={() => handleEditSave(obs.id)}
                        disabled={savingEdit}
                        style={{
                          padding: '8px 16px',
                          border: 'none',
                          borderRadius: '8px',
                          backgroundColor: '#115e59',
                          color: '#ffffff',
                          fontWeight: 600,
                          cursor: savingEdit ? 'wait' : 'pointer'
                        }}
                      >
                        {savingEdit ? 'Kaydediliyor...' : 'Kaydet'}
                      </button>

                      <button
                        type="button"
                        onClick={cancelEditing}
                        disabled={savingEdit}
                        style={{
                          padding: '8px 14px',
                          border: '1px solid #d6d3d1',
                          borderRadius: '8px',
                          backgroundColor: '#ffffff',
                          color: '#57534e',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        İptal
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p
                      style={{
                        margin: 0,
                        color: '#292524',
                        lineHeight: 1.55,
                        whiteSpace: 'pre-wrap'
                      }}
                    >
                      {obs.content}
                    </p>

                    {isAuthor && (
                      <div style={{ marginTop: '12px' }}>
                        <button
                          type="button"
                          onClick={() => startEditing(obs)}
                          style={{
                            padding: '6px 14px',
                            border: '1px solid #99c9b5',
                            borderRadius: '7px',
                            backgroundColor: '#ecf7f1',
                            color: '#115e59',
                            fontWeight: 600,
                            fontSize: '0.88rem',
                            cursor: 'pointer'
                          }}
                        >
                          Düzenle
                        </button>
                      </div>
                    )}

                    {Boolean(obs.is_edited) && (
                      <div style={{ marginTop: '10px' }}>
                        <button
                          type="button"
                          onClick={() => handleToggleHistory(obs.id)}
                          style={{
                            padding: '5px 12px',
                            border: '1px solid #d6d3d1',
                            borderRadius: '7px',
                            backgroundColor: '#ffffff',
                            color: '#344941',
                            fontWeight: 600,
                            fontSize: '0.84rem',
                            cursor: 'pointer'
                          }}
                        >
                          {openHistoryId === obs.id ? 'Geçmişi Gizle' : 'Düzenleme Geçmişi'}
                        </button>
                      </div>
                    )}

                    {openHistoryId === obs.id && (
                      <div
                        data-testid={`observation-history-${obs.id}`}
                        style={{
                          marginTop: '12px',
                          padding: '12px 14px',
                          backgroundColor: '#f5f5f4',
                          border: '1px solid #e7e5e4',
                          borderRadius: '8px'
                        }}
                      >
                        <strong
                          style={{
                            display: 'block',
                            fontSize: '0.88rem',
                            color: '#134e4a',
                            marginBottom: '8px'
                          }}
                        >
                          Düzenleme Geçmişi
                        </strong>

                        {loadingHistoryId === obs.id && (
                          <p style={{ margin: 0, fontSize: '0.86rem', color: '#57534e' }}>
                            Geçmiş yükleniyor...
                          </p>
                        )}

                        {historyError && (
                          <p role="alert" style={{ margin: 0, fontSize: '0.86rem', color: '#991b1b' }}>
                            {historyError}
                          </p>
                        )}

                        {!loadingHistoryId && !historyError && (historyByObsId[obs.id]?.length ?? 0) === 0 && (
                          <p style={{ margin: 0, fontSize: '0.86rem', color: '#57534e' }}>
                            Geçmiş kaydı bulunamadı.
                          </p>
                        )}

                        {!loadingHistoryId && !historyError && (historyByObsId[obs.id]?.length ?? 0) > 0 && (
                          <ul style={{ margin: 0, paddingLeft: '18px', display: 'grid', gap: '8px' }}>
                            {historyByObsId[obs.id].map((entry) => (
                              <li key={entry.id} style={{ fontSize: '0.86rem', color: '#292524' }}>
                                <div>
                                  <strong>{entry.editor_name}</strong> ·{' '}
                                  <span>{entry.edited_at}</span> ·{' '}
                                  <span>Tarih: {formatDisplayDate(entry.previous_date)}</span>
                                </div>
                                <div style={{ color: '#57534e', marginTop: '2px' }}>
                                  Eski içerik: {entry.previous_content}
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
