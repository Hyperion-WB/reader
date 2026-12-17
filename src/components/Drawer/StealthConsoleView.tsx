import React from 'react';
import { ChameleonModeType, StealthConfig } from '../../types/reader';
import { StorageService } from '../../services/storageService';
import {
  MousePointer,
  EyeOff,
  Download,
  Upload,
  Monitor,
  Shield,
  Sparkles,
  Power
} from 'lucide-react';
import { windowControls } from '../../services/tauriBridge';
import { IOSSwitch } from '../IOSSwitch';
import { FrostedSelect } from '../FrostedSelect';
import { readerLayouts } from '../../services/readerLayouts';
import { layoutIcons } from '../readerLayoutIcons';

interface StealthConsoleViewProps {
  stealthConfig: StealthConfig;
  onUpdateStealth: (config: StealthConfig) => void;
  onReloadAllData: () => void;
  onChangeChameleonMode?: (mode: ChameleonModeType) => void;
}

export const StealthConsoleView: React.FC<StealthConsoleViewProps> = ({
  stealthConfig,
  onUpdateStealth,
  onReloadAllData,
  onChangeChameleonMode
}) => {
  const handleToggleClickThrough = async (val: boolean) => {
    const updated = { ...stealthConfig, clickThrough: val };
    onUpdateStealth(updated);
    await windowControls.setClickThrough(val);
  };

  const handleToggleSkipTaskbar = async (val: boolean) => {
    const updated = { ...stealthConfig, skipTaskbar: val };
    onUpdateStealth(updated);
    await windowControls.setSkipTaskbar(val);
  };

  const handleExportBackup = () => {
    const json = StorageService.exportAllData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `liquid_reader_backup_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async (e: any) => {
      const file = e.target.files?.[0];
      if (file) {
        const text = await file.text();
        const success = StorageService.importAllData(text);
        if (success) {
          alert('数据恢复成功！');
          onReloadAllData();
        } else {
          alert('数据恢复失败：文件格式不匹配');
        }
      }
    };
    input.click();
  };

  const shortcutOptions = [
    { label: 'Alt + ` (波浪键，极速推荐)', value: 'Alt+`' },
    { label: 'Ctrl + Q', value: 'Ctrl+Q' },
    { label: 'F1', value: 'F1' },
    { label: 'Alt + X', value: 'Alt+X' }
  ];


  return (
    <div
      className="smooth-scroll tauri-no-drag"
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: '1 1 0px',
        minHeight: 0,
        overflowY: 'auto',
        overflowX: 'hidden',
        gap: '14px',
        padding: '2px 4px 48px 2px',
        boxSizing: 'border-box'
      }}
    >
      {/* 1. Reading appearance selector */}
      <div className="frosted-card" style={{ padding: '16px', borderRadius: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Sparkles size={15} style={{ color: 'var(--accent-color)' }} />
            <span>阅读外观 · 11 种</span>
          </div>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>切换时保留阅读进度</span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))',
            gap: '8px'
          }}
        >
          {readerLayouts.map((card) => {
            const Icon = layoutIcons[card.id];
            return <button type="button"
              key={card.id}
              disabled={!onChangeChameleonMode}
              onClick={() => onChangeChameleonMode?.(card.id)}
              className="frosted-btn"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '10px 12px',
                borderRadius: '12px',
                background: 'var(--glass-surface)',
                border: '1px solid var(--glass-border)',
                justifyContent: 'flex-start',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'border-color 150ms ease, background 150ms ease'
              }}
            >
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
                  background: `${card.color}22`,
                  color: card.color,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <Icon size={17} />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
                  <span style={{ fontWeight: 600, fontSize: '12px', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {card.label}
                  </span>
                  {card.shortcut && (
                    <span style={{ fontSize: '9.5px', color: 'var(--text-muted)', background: 'var(--glass-surface)', padding: '1px 4px', borderRadius: '4px' }}>
                      {card.shortcut}
                    </span>
                  )}
                </div>
                <span style={{ fontSize: '10.5px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {card.description}
                </span>
              </div>
            </button>;
          })}
        </div>
      </div>

      {/* 2. Boss Key Config with FrostedSelect */}
      <div className="frosted-card" style={{ padding: '16px', borderRadius: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <EyeOff size={15} style={{ color: 'var(--accent-color)' }} />
          <span>极速老板键 (0ms 瞬时抹除)</span>
        </div>

        <div>
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px' }}>全局快捷键</div>
          <FrostedSelect
            options={shortcutOptions}
            value={stealthConfig.bossKeyShortcut}
            onChange={(val) => onUpdateStealth({ ...stealthConfig, bossKeyShortcut: val })}
          />
        </div>
      </div>

      {/* 3. Mouse Proximity Auto-Fade with IOSSwitch */}
      <div className="frosted-card" style={{ padding: '16px', borderRadius: '18px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <MousePointer size={15} style={{ color: 'var(--accent-color)' }} />
            <span>鼠标离开自动淡化隐身</span>
          </div>
          <IOSSwitch
            checked={stealthConfig.mouseAutoFade}
            onChange={(val) => onUpdateStealth({ ...stealthConfig, mouseAutoFade: val })}
          />
        </div>

        {stealthConfig.mouseAutoFade && (
          <div className="animate-ios-spring">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '4px' }}>
              <span>离开后最低透明度</span>
              <span>{Math.round(stealthConfig.mouseLeaveOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="0.2"
              step="0.01"
              value={stealthConfig.mouseLeaveOpacity}
              onChange={(e) => onUpdateStealth({ ...stealthConfig, mouseLeaveOpacity: Number(e.target.value) })}
              style={{ width: '100%', accentColor: 'var(--accent-color)' }}
            />
          </div>
        )}
      </div>

      {/* 4. Advanced Stealth Toggles with IOSSwitches */}
      <div className="frosted-card" style={{ padding: '16px', borderRadius: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Shield size={15} style={{ color: 'var(--accent-color)' }} />
          <span>桌面窗口行为</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: '12.5px', color: 'var(--text-primary)' }}>在任务栏隐藏窗口图标</span>
          <IOSSwitch
            checked={stealthConfig.skipTaskbar}
            onChange={(val) => handleToggleSkipTaskbar(val)}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: '12.5px', color: 'var(--text-primary)' }}>鼠标穿透 (直接点击下层软件)</span>
          <IOSSwitch
            checked={stealthConfig.clickThrough}
            onChange={(val) => handleToggleClickThrough(val)}
          />
        </div>
      </div>

      {/* 5. Window Close Action Preference */}
      <div className="frosted-card" style={{ padding: '16px', borderRadius: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Power size={15} style={{ color: 'var(--accent-color)' }} />
          <span>点击关闭 (X) 时的行为</span>
        </div>

        <FrostedSelect
          options={[
            { label: '每次点击关闭时询问', value: 'ask' },
            { label: '最小化到系统托盘 (保持后台运行)', value: 'tray' },
            { label: '彻底退出程序', value: 'exit' }
          ]}
          value={localStorage.getItem('liquid_reader_close_action') || 'ask'}
          onChange={(val) => {
            localStorage.setItem('liquid_reader_close_action', val);
            // trigger custom storage event for sync
            window.dispatchEvent(new Event('storage'));
          }}
        />
        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
          选择“最小化到系统托盘”可保持后台运行，随时使用快捷键 <kbd style={{ padding: '1px 4px', borderRadius: '4px', background: 'rgba(0,0,0,0.2)', fontSize: '10px' }}>Alt + `</kbd> 唤醒。
        </div>
      </div>

      {/* 6. Backup & Cloud Sync */}
      <div className="frosted-card" style={{ padding: '16px', borderRadius: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Monitor size={15} style={{ color: 'var(--accent-color)' }} />
          <span>数据备份与迁移</span>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            onClick={handleExportBackup}
            className="frosted-btn"
            style={{ flex: 1, padding: '8px', borderRadius: '10px' }}
          >
            <Download size={13} />
            <span>导出全量配置与书架</span>
          </button>
          <button
            onClick={handleImportBackup}
            className="frosted-btn"
            style={{ flex: 1, padding: '8px', borderRadius: '10px' }}
          >
            <Upload size={13} />
            <span>恢复备份数据</span>
          </button>
        </div>
      </div>
    </div>
  );
};
