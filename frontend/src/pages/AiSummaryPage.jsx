import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';

// Date nesnesini yerel saate göre YYYY-MM-DD metnine çevirir
const toDateString = (date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');

// Bu haftanın Pazartesi - Pazar aralığı
const getCurrentWeekRange = () => {
  const monday = new Date();
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { from: toDateString(monday), to: toDateString(sunday) };
};

// Kaynak kaydın id'sinden (event-3) Türkçe tür adı üretir
const sourceLabel = (id) => {
  const [type, number] = String(id).split('-');
  const names = { event: 'Etkinlik', task: 'Görev', observation: 'Gözlem' };
  return `${names[type] || 'Kayıt'} #${number}`;
};

const AREA_LABELS = {
  academic: 'Akademik',
  language: 'Dil',
  motor: 'Motor Beceriler',
  'social-emotional': 'Sosyal-Duygusal',
  'self-care': 'Öz Bakım',
};

// Önerilen görev için varsayılan son tarih: bugünden 7 gün sonra (kullanıcı değiştirebilir)
const defaultDueDate = () => {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  return toDateString(date);
};

const cardStyle = {
  backgroundColor: '#fff',
  border: '1px solid #e7e5e4',
  borderRadius: '8px',
  padding: '1.5rem',
  marginBottom: '1rem',
};

const inputStyle = {
  padding: '0.45rem 0.6rem',
  border: '1px solid #d6d3d1',
  borderRadius: '6px',
  fontSize: '0.95rem',
};

// Tek bir AI görev önerisi: insan tarihi seçip görevi atar ya da öneriyi reddeder
function SuggestionCard({ suggestion, childId, token }) {
  const [dueDate, setDueDate] = useState(defaultDueDate());
  const [status, setStatus] = useState('idle'); // idle | saving | assigned | dismissed
  const [error, setError] = useState('');

  if (status === 'dismissed') return null;

  const assign = async () => {
    setStatus('saving');
    setError('');

    try {
      const response = await fetch(`/api/children/${childId}/tasks`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: suggestion.title,
          description: suggestion.description,
          area: suggestion.area,
          dueDate,
        }),
      });

      if (!response.ok) {
        if (response.status === 403) throw new Error('Bu çocuğa görev atama yetkiniz yok.');
        throw new Error('Görev atanamadı. Tarihi kontrol edip tekrar deneyin.');
      }

      setStatus('assigned');
    } catch (err) {
      setError(err.message || 'Görev atanamadı.');
      setStatus('idle');
    }
  };

  return (
    <li
      data-testid="task-suggestion"
      style={{
        border: '1px solid #e7e5e4',
        borderRadius: '8px',
        padding: '1rem',
        marginBottom: '0.75rem',
        backgroundColor: '#fafaf9',
      }}
    >
      <strong style={{ color: '#134e4a' }}>{suggestion.title}</strong>
      <span
        style={{
          marginLeft: '0.6rem',
          backgroundColor: '#ccfbf1',
          color: '#134e4a',
          padding: '0.15rem 0.6rem',
          borderRadius: '999px',
          fontSize: '0.8rem',
        }}
      >
        {AREA_LABELS[suggestion.area] || suggestion.area}
      </span>

      {suggestion.description && (
        <p style={{ color: '#57534e', margin: '0.5rem 0' }}>{suggestion.description}</p>
      )}

      <p style={{ color: '#57534e', fontSize: '0.85rem', margin: '0.25rem 0 0.75rem' }}>
        Dayandığı kayıtlar: {suggestion.sources.map(sourceLabel).join(', ')}
      </p>

      {status === 'assigned' ? (
        <p role="status" style={{ color: '#115e59', margin: 0 }}>Görev atandı.</p>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', color: '#57534e', fontSize: '0.85rem' }}>
            Son tarih
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              disabled={status === 'saving'}
              style={inputStyle}
            />
          </label>
          <button
            type="button"
            onClick={assign}
            disabled={status === 'saving' || !dueDate}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: '6px',
              border: 'none',
              backgroundColor: '#115e59',
              color: '#fff',
              cursor: status === 'saving' ? 'wait' : 'pointer',
            }}
          >
            {status === 'saving' ? 'Atanıyor...' : 'Göreve dönüştür'}
          </button>
          <button
            type="button"
            onClick={() => setStatus('dismissed')}
            disabled={status === 'saving'}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: '6px',
              border: '1px solid #d6d3d1',
              backgroundColor: '#fff',
              color: '#57534e',
              cursor: 'pointer',
            }}
          >
            Reddet
          </button>
        </div>
      )}

      {error && (
        <p role="alert" style={{ color: '#991b1b', fontSize: '0.9rem', margin: '0.5rem 0 0' }}>{error}</p>
      )}
    </li>
  );
}

export default function AiSummaryPage() {
  const { childId } = useParams();
  const { user, token } = useAuth();

  const [childName, setChildName] = useState('');
  const [range, setRange] = useState(getCurrentWeekRange());

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const [feedback, setFeedback] = useState(null); // 'helpful' | 'incorrect' | null
  const [feedbackSaving, setFeedbackSaving] = useState(false);
  const [feedbackError, setFeedbackError] = useState('');

  const [suggestionResult, setSuggestionResult] = useState(null);
  const [suggestionLoading, setSuggestionLoading] = useState(false);
  const [suggestionError, setSuggestionError] = useState('');

  const backPath = user?.role === 'specialist' ? '/specialist/children' : '/parent/dashboard';

  // Çocuğun adını başlıkta göstermek için (başarısız olursa sayfa yine çalışır)
  useEffect(() => {
    const controller = new AbortController();

    const loadName = async () => {
      try {
        const response = await fetch('/api/children', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!response.ok) return;
        const list = await response.json();
        const child = list.find((item) => String(item.id) === String(childId));
        if (child && !controller.signal.aborted) setChildName(child.name);
      } catch {
        // ad gösterilemezse sorun değil
      }
    };

    loadName();
    return () => controller.abort();
  }, [childId, token]);

  const generate = async () => {
    setLoading(true);
    setError('');
    setResult(null);
    setFeedback(null);
    setFeedbackError('');

    try {
      const response = await fetch(
        `/api/children/${childId}/ai-summary?from=${range.from}&to=${range.to}`,
        { method: 'POST', headers: { Authorization: `Bearer ${token}` } }
      );

      if (!response.ok) {
        if (response.status === 401) throw new Error('Oturum geçersiz. Lütfen yeniden giriş yapın.');
        if (response.status === 403) throw new Error('Bu çocuğun özetini görüntüleme yetkiniz yok.');
        if (response.status === 400) throw new Error('Tarih aralığı geçersiz.');
        if (response.status === 502) {
          throw new Error('Yapay zekâ özeti şu anda oluşturulamadı. Lütfen biraz sonra tekrar deneyin.');
        }
        throw new Error(`Özet alınamadı (HTTP ${response.status}).`);
      }

      setResult(await response.json());
    } catch (err) {
      setError(err.message || 'Sunucuya bağlanılamadı.');
    } finally {
      setLoading(false);
    }
  };

  const getSuggestions = async () => {
    setSuggestionLoading(true);
    setSuggestionError('');
    setSuggestionResult(null);

    try {
      const response = await fetch(
        `/api/children/${childId}/ai-task-suggestions?from=${range.from}&to=${range.to}`,
        { method: 'POST', headers: { Authorization: `Bearer ${token}` } }
      );

      if (!response.ok) {
        if (response.status === 401) throw new Error('Oturum geçersiz. Lütfen yeniden giriş yapın.');
        if (response.status === 403) throw new Error('Bu çocuk için öneri alma yetkiniz yok.');
        if (response.status === 400) throw new Error('Tarih aralığı geçersiz.');
        if (response.status === 502) {
          throw new Error('Yapay zekâ önerileri şu anda oluşturulamadı. Lütfen biraz sonra tekrar deneyin.');
        }
        throw new Error(`Öneriler alınamadı (HTTP ${response.status}).`);
      }

      setSuggestionResult(await response.json());
    } catch (err) {
      setSuggestionError(err.message || 'Sunucuya bağlanılamadı.');
    } finally {
      setSuggestionLoading(false);
    }
  };

  const sendFeedback = async (rating) => {
    if (!result) return;
    setFeedbackSaving(true);
    setFeedbackError('');

    try {
      const response = await fetch(`/api/children/${childId}/ai-summary/feedback`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ rating, from: result.from, to: result.to }),
      });

      if (!response.ok) throw new Error('Geri bildirim kaydedilemedi.');
      setFeedback(rating);
    } catch (err) {
      setFeedbackError(err.message || 'Geri bildirim kaydedilemedi.');
    } finally {
      setFeedbackSaving(false);
    }
  };

  const feedbackButton = (rating, text) => {
    const selected = feedback === rating;
    return (
      <button
        type="button"
        onClick={() => sendFeedback(rating)}
        disabled={feedbackSaving}
        aria-pressed={selected}
        style={{
          padding: '0.45rem 0.9rem',
          borderRadius: '6px',
          border: '1px solid #115e59',
          backgroundColor: selected ? '#115e59' : '#fff',
          color: selected ? '#fff' : '#115e59',
          cursor: feedbackSaving ? 'wait' : 'pointer',
          fontSize: '0.9rem',
        }}
      >
        {text}
      </button>
    );
  };

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#fafaf9', textAlign: 'left' }}>
      <Navbar />
      <main style={{ maxWidth: '960px', margin: '2rem auto', padding: '0 1.5rem' }}>
        <Link to={backPath} style={{ color: '#115e59', fontSize: '0.9rem' }}>
          ← Geri dön
        </Link>

        <h1 style={{ fontSize: '1.75rem', color: '#1b1919', margin: '0.75rem 0 0.5rem' }}>
          Haftalık AI Özeti{childName && ` · ${childName}`}
        </h1>
        <p style={{ color: '#57534e', marginBottom: '1.5rem' }}>
          Seçilen haftadaki etkinlik, görev ve uzman gözlemlerinden yapay zekâ ile kısa bir özet oluşturulur.
          Özet sadece bir destek aracıdır; tanı koymaz, karar vermez.
        </p>

        <div style={cardStyle}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'flex-end' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', color: '#57534e', fontSize: '0.85rem' }}>
              Başlangıç
              <input
                type="date"
                value={range.from}
                onChange={(e) => {
                  const value = e.target.value;
                  setRange((previous) => ({ ...previous, from: value }));
                }}
                style={inputStyle}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', color: '#57534e', fontSize: '0.85rem' }}>
              Bitiş
              <input
                type="date"
                value={range.to}
                onChange={(e) => {
                  const value = e.target.value;
                  setRange((previous) => ({ ...previous, to: value }));
                }}
                style={inputStyle}
              />
            </label>
            <button
              type="button"
              onClick={generate}
              disabled={loading || !range.from || !range.to}
              style={{
                padding: '0.55rem 1.1rem',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: loading ? '#5eaaa3' : '#115e59',
                color: '#fff',
                fontSize: '0.95rem',
                cursor: loading ? 'wait' : 'pointer',
              }}
            >
              {loading ? 'Özet hazırlanıyor...' : 'Özet oluştur'}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            style={{
              backgroundColor: '#fee2e2',
              color: '#991b1b',
              padding: '0.75rem',
              borderRadius: '6px',
              marginBottom: '1rem',
              fontSize: '0.9rem',
            }}
          >
            {error}
          </div>
        )}

        {result && !result.generated && (
          <div style={cardStyle}>
            <p style={{ color: '#57534e', margin: 0 }}>
              Bu tarih aralığında özetlenecek kayıt bulunmuyor ({result.from} – {result.to}).
            </p>
          </div>
        )}

        {result && result.generated && (
          <div style={cardStyle}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
              <span
                style={{
                  backgroundColor: '#ccfbf1',
                  color: '#134e4a',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  padding: '0.2rem 0.6rem',
                  borderRadius: '999px',
                }}
              >
                {result.label}
              </span>
              <span style={{ color: '#57534e', fontSize: '0.85rem' }}>
                {result.from} – {result.to}
              </span>
            </div>

            <p style={{ color: '#1b1919', lineHeight: 1.6, whiteSpace: 'pre-wrap', margin: '0 0 1rem' }}>
              {result.text}
            </p>

            <h2 style={{ fontSize: '0.95rem', color: '#134e4a', margin: '0 0 0.5rem' }}>
              Kaynak kayıtlar
            </h2>
            {result.sources.length === 0 ? (
              <p style={{ color: '#57534e', fontSize: '0.9rem', margin: '0 0 1rem' }}>Kaynak belirtilmedi.</p>
            ) : (
              <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 1rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                {result.sources.map((id) => (
                  <li
                    key={id}
                    style={{
                      border: '1px solid #e7e5e4',
                      borderRadius: '6px',
                      padding: '0.2rem 0.55rem',
                      fontSize: '0.85rem',
                      color: '#57534e',
                    }}
                  >
                    {sourceLabel(id)}
                  </li>
                ))}
              </ul>
            )}

            <div style={{ borderTop: '1px solid #e7e5e4', paddingTop: '1rem' }}>
              <p style={{ color: '#57534e', fontSize: '0.9rem', margin: '0 0 0.5rem' }}>
                Bu özet işinize yaradı mı?
              </p>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                {feedbackButton('helpful', 'Faydalı')}
                {feedbackButton('incorrect', 'Hatalı')}
                {feedback && (
                  <span style={{ color: '#115e59', fontSize: '0.9rem' }}>Geri bildiriminiz kaydedildi, teşekkürler.</span>
                )}
                {feedbackError && (
                  <span role="alert" style={{ color: '#991b1b', fontSize: '0.9rem' }}>{feedbackError}</span>
                )}
              </div>
            </div>
          </div>
        )}

        <div style={{ ...cardStyle, marginTop: '1.5rem' }}>
          <h2 style={{ fontSize: '1.1rem', color: '#134e4a', margin: '0 0 0.5rem' }}>
            AI görev önerileri
          </h2>
          <p style={{ color: '#57534e', fontSize: '0.9rem', margin: '0 0 1rem' }}>
            Seçilen tarih aralığındaki görev ve gözlemlere bakarak en fazla 3 görev önerisi sunar.
            Öneriler sadece birer taslaktır: hangisinin atanacağına siz karar verirsiniz.
          </p>

          <button
            type="button"
            onClick={getSuggestions}
            disabled={suggestionLoading || !range.from || !range.to}
            style={{
              padding: '0.55rem 1.1rem',
              borderRadius: '6px',
              border: 'none',
              backgroundColor: suggestionLoading ? '#5eaaa3' : '#115e59',
              color: '#fff',
              fontSize: '0.95rem',
              cursor: suggestionLoading ? 'wait' : 'pointer',
            }}
          >
            {suggestionLoading ? 'Öneriler hazırlanıyor...' : 'Görev önerisi al'}
          </button>

          {suggestionError && (
            <p role="alert" style={{ color: '#991b1b', fontSize: '0.9rem', margin: '1rem 0 0' }}>
              {suggestionError}
            </p>
          )}

          {suggestionResult && !suggestionResult.generated && (
            <p style={{ color: '#57534e', margin: '1rem 0 0' }}>
              Bu tarih aralığında öneri üretmek için kayıt bulunmuyor.
            </p>
          )}

          {suggestionResult && suggestionResult.generated && (
            <div style={{ marginTop: '1rem' }}>
              <span
                style={{
                  backgroundColor: '#ccfbf1',
                  color: '#134e4a',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  padding: '0.2rem 0.6rem',
                  borderRadius: '999px',
                }}
              >
                {suggestionResult.label}
              </span>

              {suggestionResult.suggestions.length === 0 ? (
                <p style={{ color: '#57534e', margin: '1rem 0 0' }}>
                  Kayıtlar yararlı bir öneri üretmek için yeterli değil.
                </p>
              ) : (
                <ul style={{ listStyle: 'none', padding: 0, margin: '1rem 0 0' }}>
                  {suggestionResult.suggestions.map((suggestion, index) => (
                    <SuggestionCard
                      key={`${suggestionResult.from}-${suggestionResult.to}-${index}`}
                      suggestion={suggestion}
                      childId={childId}
                      token={token}
                    />
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}