/** 點右上角「半畝塘」展開的池塘小抄：魚兒名冊、改名、水聲、明信片、換機備份。 */
import { useState } from 'react';
import type { StorageIssue } from './store';
import type { FormEvent } from 'react';
import Portrait from './Portrait';
import type { PondRoster, RosterFish } from './roster';

interface Props {
  /** 例如「秋・晴」。 */
  meta: string;
  roster: PondRoster;
  soundOn: boolean;
  onToggleSound: () => void;
  postcardBusy: boolean;
  onPostcard: () => void;
  onFind: (id: string) => void;
  onRename: (id: string, name: string) => boolean;
  issue: () => StorageIssue | null;
  exportCode: () => string;
  /** 匯入成功回傳 true。 */
  importCode: (code: string) => boolean | null;
}

export default function PondStatus({
  meta, roster, soundOn, onToggleSound, postcardBusy, onPostcard, onFind, onRename, exportCode, importCode, issue,
}: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [backupInput, setBackupInput] = useState('');
  const [manualCopy, setManualCopy] = useState('');
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  const startRename = (fish: RosterFish) => {
    setEditingId(fish.id);
    setDraftName(fish.name);
  };

  const submitRename = (event: FormEvent) => {
    event.preventDefault();
    if (editingId && onRename(editingId, draftName)) setEditingId(null);
  };

  const handleCopyBackup = async () => {
    setManualCopy('');
    const code = exportCode();
    if (!code) {
      setBackupMsg('無法完整讀取這座池塘，沒有複製。');
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      setBackupMsg('已複製池塘紀錄，換手機貼上即可還原');
    } catch {
      setManualCopy(code);
      setBackupMsg('請全選複製下方紀錄文字保存');
    }
  };

  const handleImportBackup = () => {
    const outcome = importCode(backupInput);
    if (outcome === null) {
      setBackupMsg('已取消，原本的池塘沒有更動。');
    } else if (outcome) {
      setBackupInput('');
      setManualCopy('');
      setBackupMsg('已還原池塘紀錄');
    } else if (issue()) {
      setBackupMsg('未還原。請保留備份碼，稍後再試。');
    } else {
      setBackupMsg('紀錄格式不正確，請確認是否完整複製');
    }
  };

  const renderFishRow = (fish: RosterFish, home: boolean) => (
    <li key={fish.id} className="pp-fish-item">
      {home ? (
        <button type="button" className="pp-find" aria-label={`在水面找${fish.name}`} onClick={() => onFind(fish.id)}>
          <Portrait profile={fish.profile} />
        </button>
      ) : <Portrait profile={fish.profile} />}
      <div>
        {editingId === fish.id ? (
          <form className="pp-rename-form" onSubmit={submitRename}>
            <input
              type="text"
              className="pp-rename-input"
              value={draftName}
              maxLength={48}
              autoFocus
              aria-label="新名字"
              onChange={(e) => setDraftName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') setEditingId(null); }}
            />
            <button type="submit" className="pp-mini-btn">存</button>
            <button type="button" className="pp-mini-btn" onClick={() => setEditingId(null)}>取消</button>
          </form>
        ) : (
          <div className="pp-fish-head">
            <button type="button" className="pp-fish-name" onClick={() => startRename(fish)} title="點一下改名">
              {fish.name}
            </button>
            <span className="pp-fish-tag">{fish.variety}</span>
            {fish.bornOn && <span className="pp-fish-stage">{fish.stage.label}</span>}
          </div>
        )}
        <p className="pp-fish-note">{fish.personality}</p>
      </div>
    </li>
  );

  return (
    <aside id="pp-pond-status" className="pp-status" aria-label="池塘近況">
      <div className="pp-status-top">
        <p className="pp-status-meta">{meta}</p>
        <div className="pp-status-actions">
          <button type="button" className="pp-action-pill" aria-pressed={soundOn} onClick={onToggleSound}>
            <span className="pp-action-label">{soundOn ? '水聲開' : '水聲關'}</span>
          </button>
          <button type="button" className="pp-action-pill" disabled={postcardBusy} onClick={onPostcard}>
            <span className="pp-action-label">{postcardBusy ? '存圖中' : '拍明信片'}</span>
          </button>
        </div>
      </div>
      {roster.reunionDays > 0 && (
        <p className="pp-status-reunion">好久沒來，大家都在池裡等你。</p>
      )}
      <div className="pp-status-section">
        <p className="pp-status-label">在家（{roster.home.length} 隻）・點魚找牠，點名字改名</p>
        <ul className="pp-fish-list">{roster.home.map(fish => renderFishRow(fish, true))}</ul>
      </div>
      <div className="pp-status-section">
        <p className="pp-status-label">出門中</p>
        {roster.away.length > 0 ? (
          <ul className="pp-fish-list">{roster.away.map(fish => renderFishRow(fish, false))}</ul>
        ) : (
          <p className="pp-fish-note">今天大家都在</p>
        )}
      </div>
      <p className="pp-status-foot">
        已來餵過 {roster.stats.totalFedDays} 天・近 7 天 {roster.stats.recentFedDays} 天
      </p>
      <details className="pp-backup">
        <summary>換機備份與還原</summary>
        <div className="pp-backup-body">
          <button type="button" className="pp-action-pill" onClick={handleCopyBackup}>複製池塘紀錄</button>
          {manualCopy && <textarea className="pp-backup-input" rows={2} readOnly
            aria-label="可複製的本機紀錄" onFocus={event => event.target.select()} value={manualCopy} />}
          <textarea
            aria-label="要還原的備份碼"
            className="pp-backup-input"
            rows={2}
            placeholder="貼上先前備份的紀錄文字"
            value={backupInput}
            onChange={(e) => { setBackupInput(e.target.value); setBackupMsg(null); }}
          />
          <button type="button" className="pp-action-pill" onClick={handleImportBackup}>匯入還原</button>
          {backupMsg && <p className="pp-backup-msg" role="status">{backupMsg}</p>}
        </div>
      </details>
    </aside>
  );
}
