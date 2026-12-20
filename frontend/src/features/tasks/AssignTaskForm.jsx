
import { useState } from 'react';

const WEEKDAYS = [
  [1, 'Pzt'], [2, 'Sal'], [3, 'Çar'], [4, 'Per'],
  [5, 'Cum'], [6, 'Cmt'], [7, 'Paz']
];




function toIsoDate(value) {
  // GG.AA.YYYY formatını kontrol et
  if (!/^\d{2}\.\d{2}\.\d{4}$/.test(value)) {
    return null;
  }

  const [day, month, year] = value.split('.').map(Number);

  // Gerçek bir takvim tarihi olup olmadığını kontrol et
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  // Backend için YYYY-MM-DD formatına dönüştür
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}


export default function AssignTaskForm({ role, childId, token, onTaskAssigned }) {

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [area, setArea] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [requiresParentApproval, setRequiresParentApproval] = useState(false);
  const [isRecurring, setIsRecurring] = useState(false);
  const [repeatDays, setRepeatDays] = useState([]);
  const [repeatWeeks, setRepeatWeeks] = useState(2);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setMessage('');

    // Zorunlu görev bilgilerini kontrol et
    if (!title.trim() || !area || !dueDate) {
      setError('Lütfen zorunlu alanları doldurun.');
      return;
    }

    // Görev atanacak çocuğun seçildiğini kontrol et
    if (
      !Number.isSafeInteger(Number(childId)) ||
      Number(childId) <= 0 ||
      !token
    ) {
      setError('Geçerli bir çocuk seçilmeli ve giriş yapılmalıdır.');
      return;
    }

    const isoDueDate = toIsoDate(dueDate);

    if (!isoDueDate) {
      setError('Geçerli bir tarih girin (GG.AA.YYYY).');
      return;
    }

    if (isRecurring && repeatDays.length === 0) {
      setError('Tekrar için en az bir gün seçin.');
      return;
    }

    const newTask = {
      title: title.trim(),
      description: description.trim(),
      area,
      dueDate: isoDueDate, requiresParentApproval,
      ...(isRecurring ? { recurrence: { days: repeatDays, weeks: repeatWeeks } } : {})
    };


    setIsSubmitting(true);

    try {
      // G3-64 API'sine gerçek görev atama isteği gönder
      const response = await fetch(
        `/api/children/${childId}/tasks`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify(newTask)
        }
      );

      const data = await response.json().catch(() => ({}));

      // Backend'den dönen hata durumlarını işle
      if (!response.ok) {
        if (response.status === 401) {
          throw new Error('Oturum geçersiz. Yeniden giriş yapın.');
        }

        if (response.status === 403) {
          throw new Error(
            'Bu çocuğa görev atama yetkiniz bulunmuyor.'
          );
        }

        throw new Error(
          data.error || `Görev atanamadı (HTTP ${response.status}).`
        );
      }

      // Görev başarıyla kaydedildiğinde formu temizle
      setMessage(isRecurring
        ? `${data.createdCount} tekrarlanan görev başarıyla atandı.`
        : 'Görev başarıyla atandı.');
      setTitle('');
      setDescription('');
      setArea('');
      setDueDate('');
      setRequiresParentApproval(false);
      setIsRecurring(false);
      setRepeatDays([]);
      setRepeatWeeks(2);

      // İleride görev listesinin yenilenmesini sağlar
      if (onTaskAssigned) {
        onTaskAssigned(data.task);
      }
    } catch (err) {
      setError(err.message || 'Görev atanamadı.');
    } finally {
      setIsSubmitting(false);
    }
  }

  // Çocuklar görev atama formunu göremez
  if (role !== 'parent' && role !== 'specialist') {
    return null;
  }

  const inputStyle = {
    display: 'block',
    width: '100%',
    boxSizing: 'border-box',
    marginTop: '6px',
    padding: '10px',
    border: '1px solid #d6e4dc',
    borderRadius: '8px',
    backgroundColor: '#fff',
    color: '#344941'
  };

  return (
    <section
      style={{
        padding: '24px',
        backgroundColor: '#fff',
        border: '1px solid #e7e5e4',
        borderRadius: '12px'
      }}
    >
      <h2 style={{ color: '#134e4a', marginTop: 0 }}>
        Görev Ata
      </h2>

      <form
        onSubmit={handleSubmit}
        noValidate
        style={{
          display: 'grid',
          gap: '16px',
          maxWidth: '480px'
        }}
      >
        <label>
          Görev Başlığı *
          <input
            type="text"
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Örn. 20 dakika kitap oku"
            maxLength={200}
            style={inputStyle}
          />
        </label>

        <label>
          Açıklama (isteğe bağlı)
          <textarea
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="Görevi açıklayın"
            rows={3}
            style={inputStyle}
          />
        </label>
        <label>
          Gelişim Alanı *
          <select
            value={area}
            onChange={e => setArea(e.target.value)}
            style={inputStyle}
            required
          >
            <option value="" disabled hidden>
              Gelişim alanını seçin
            </option>
            <option value="academic">Akademik</option>
            <option value="language">Dil</option>
            <option value="motor">Motor Beceriler</option>
            <option value="social-emotional">Sosyal-Duygusal</option>
            <option value="self-care">Öz Bakım</option>
          </select>
        </label>


        <label>
          {isRecurring ? 'Başlangıç tarihi (GG.AA.YYYY) *' : 'Tarih (GG.AA.YYYY) *'}
          <input
            type="text"
            inputMode="numeric"
            value={dueDate}
            onChange={e => setDueDate(e.target.value)}
            placeholder="Örn. 20.11.2026"
            maxLength={10}
            style={inputStyle}
          />
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input type="checkbox" checked={requiresParentApproval} onChange={e => setRequiresParentApproval(e.target.checked)} />
          Ebeveyn onayı gerekir
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            type="checkbox"
            checked={isRecurring}
            onChange={e => setIsRecurring(e.target.checked)}
          />
          Haftalık tekrarla
        </label>

        {isRecurring && (
          <fieldset style={{ border: '1px solid #d6e4dc', borderRadius: '8px', padding: '12px', minWidth: 0 }}>
            <legend style={{ color: '#134e4a', fontWeight: 600 }}>Tekrar günleri</legend>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
              {WEEKDAYS.map(([day, label]) => (
                <label key={day} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <input
                    type="checkbox"
                    checked={repeatDays.includes(day)}
                    onChange={e => setRepeatDays(previous =>
                      e.target.checked ? [...previous, day] : previous.filter(value => value !== day)
                    )}
                  />
                  {label}
                </label>
              ))}
            </div>
            <label style={{ display: 'block', marginTop: '12px' }}>
              Kaç hafta?
              <select
                value={repeatWeeks}
                onChange={e => setRepeatWeeks(Number(e.target.value))}
                style={inputStyle}
              >
                {Array.from({ length: 12 }, (_, index) => index + 1).map(weeks => (
                  <option key={weeks} value={weeks}>{weeks} hafta</option>
                ))}
              </select>
            </label>
            <p style={{ color: '#57534e', marginBottom: 0, fontSize: '0.9rem' }}>
              Başlangıç tarihinden itibaren seçilen günlerde {repeatDays.length * repeatWeeks} görev oluşturulur.
            </p>
          </fieldset>
        )}

        {error && (
          <p role="alert" style={{ color: '#991b1b' }}>
            {error}
          </p>
        )}

        {message && (
          <p role="status" style={{ color: '#115e59' }}>
            {message}
          </p>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          style={{
            padding: '12px 18px',
            border: 'none',
            borderRadius: '8px',
            backgroundColor: '#115e59',
            color: '#fff',
            cursor: isSubmitting ? 'wait' : 'pointer',
            fontWeight: 600
          }}
        >
          {isSubmitting ? 'Kaydediliyor...' : 'Görev Ata'}
        </button>
      </form>
    </section>
  );
}