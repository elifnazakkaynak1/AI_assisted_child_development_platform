
import { useEffect, useState } from 'react';

const AREAS = {
  academic: 'Akademik',
  language: 'Dil',
  motor: 'Motor',
  'social-emotional': 'Sosyal-Duygusal',
  'self-care': 'Öz Bakım'
};

function formatDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDateTR(isoDate) {
  const [year, month, day] = isoDate.split('-');
  return `${day}.${month}.${year}`;
}

function parseDateTR(value) {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);

  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    year < 100 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return `${match[3]}-${match[2]}-${match[1]}`;
}

function changeWeek(dateString, direction) {
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + direction * 7);
  return date.toISOString().slice(0, 10);
}

export default function WeeklyStatistics({ childId, token, refreshKey = 0 }) {
  const [selectedDate, setSelectedDate] = useState(
    () => formatDate(new Date())
  );

  const [dateText, setDateText] = useState(
  () => formatDateTR(formatDate(new Date()))
);
const [dateError, setDateError] = useState('');

useEffect(() => {
  setDateText(formatDateTR(selectedDate));
}, [selectedDate]);

  const [statistics, setStatistics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshCount, setRefreshCount] = useState(0);

  useEffect(() => {
    if (!childId || !token) {
      setStatistics(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();

    async function loadStatistics() {
      setLoading(true);
      setError('');
      setStatistics(null);

      try {
        const response = await fetch(
          `/api/analytics/${childId}?week=${selectedDate}`,
          {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal
          }
        );

        if (!response.ok) {
          throw new Error(`İstatistikler alınamadı (HTTP ${response.status}).`);
        }

        const data = await response.json();

        if (!controller.signal.aborted) {
          setStatistics(data);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadStatistics();
    return () => controller.abort();
  }, [childId, token, selectedDate, refreshKey, refreshCount]);

  const buttonStyle = {
    padding: '10px 14px',
    backgroundColor: '#ffffff',
    color: '#115e59',
    border: '1px solid #115e59',
    borderRadius: '9px',
    cursor: 'pointer',
    fontWeight: 600
  };

  return (
    <section style={{
      marginTop: '28px',
      padding: '28px',
      backgroundColor: '#ffffff',
      border: '1px solid #e7e5e4',
      borderRadius: '16px'
    }}>
      <h2 style={{
        marginTop: 0,
        marginBottom: '8px',
        color: '#134e4a',
        fontSize: '1.5rem'
      }}>
        Haftalık Gelişim İstatistikleri
      </h2>

      <p style={{ color: '#57534e' }}>
        Seçilen haftanın görev tamamlama oranlarını ve gelişim alanlarını inceleyebilirsiniz.
      </p>

      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '10px',
        alignItems: 'center',
        margin: '22px 0'
      }}>
        <button
          type="button"
          style={buttonStyle}
          onClick={() => setSelectedDate(date => changeWeek(date, -1))}
        >
          ← Önceki Hafta
        </button>

        <input
        type="text"
        inputMode="numeric"
        aria-label="İstatistik tarihi"
        placeholder="GG.AA.YYYY"
        value={dateText}
        maxLength={10}
        onChange={e => {
            const value = e.target.value;
            setDateText(value);
            setDateError('');

            const parsed = parseDateTR(value);
            if (parsed) setSelectedDate(parsed);
        }}
        onBlur={() => {
            if (!parseDateTR(dateText)) {
            setDateError('Geçerli bir tarih girin (GG.AA.YYYY).');
            }
        }}
        style={{
            padding: '10px',
            border: '1px solid #d6d3d1',
            borderRadius: '9px',
            color: '#344941',
            width: '125px'
        }}
        />
        {dateError && (
        <span role="alert" style={{ color: '#b42318' }}>
            {dateError}
        </span>
        )}

        <button
          type="button"
          style={buttonStyle}
          onClick={() => setSelectedDate(date => changeWeek(date, 1))}
        >
          Sonraki Hafta →
        </button>

        <button
          type="button"
          style={buttonStyle}
          onClick={() => setRefreshCount(count => count + 1)}
        >
          Yenile
        </button>
      </div>

      {loading && <p role="status">İstatistikler yükleniyor...</p>}

      {error && (
        <p role="alert" style={{ color: '#b42318' }}>{error}</p>
      )}

      {!loading && statistics && (
        <>
          <p style={{ color: '#57534e', marginBottom: '16px' }}>
            <strong>Hafta:</strong> {formatDateTR(statistics.weekStart)} – {formatDateTR(statistics.weekEnd)}
          </p>

          <div style={{
            backgroundColor: '#ecf7f1',
            padding: '22px',
            borderRadius: '12px',
            marginBottom: '24px'
          }}>
            <h3 style={{ color: '#134e4a', marginTop: 0 }}>
              Genel Tamamlanma Oranı
            </h3>

            <div style={{
              fontSize: '2rem',
              fontWeight: 700,
              color: '#115e59'
            }}>
              %{statistics.completionRate}
            </div>

            <p style={{ color: '#57534e', marginBottom: '12px' }}>
              {statistics.completedTasks} / {statistics.totalTasks} görev tamamlandı
            </p>

            <progress
              value={statistics.completionRate}
              max="100"
              aria-label="Genel tamamlanma oranı"
              style={{ width: '100%', accentColor: '#115e59' }}
            />
          </div>

          {statistics.totalTasks === 0 && (
            <p style={{ color: '#78716c' }}>
              Bu hafta için henüz görev bulunmuyor.
            </p>
          )}

          <h3 style={{ color: '#134e4a' }}>
            Gelişim Alanlarına Göre
          </h3>

          {Object.entries(AREAS).map(([area, label]) => {
            const data = statistics.byArea?.[area] ?? {
              total: 0,
              completed: 0,
              completionRate: 0
            };

            return (
              <div key={area} style={{
                marginBottom: '16px',
                paddingBottom: '12px',
                borderBottom: '1px solid #e7e5e4'
              }}>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: '12px',
                  marginBottom: '8px'
                }}>
                  <strong style={{ color: '#344941' }}>{label}</strong>
                  <span style={{ color: '#115e59', fontWeight: 600 }}>
                    %{data.completionRate} ({data.completed}/{data.total})
                  </span>
                </div>

                <progress
                  value={data.completionRate}
                  max="100"
                  aria-label={`${label} tamamlanma oranı`}
                  style={{ width: '100%', accentColor: '#115e59' }}
                />
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
