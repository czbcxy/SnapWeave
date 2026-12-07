import { createRequire } from 'node:module';
import path from 'node:path';

interface KoffiLib {
  func: (signature: string) => (...args: unknown[]) => unknown;
}

interface KoffiModule {
  load: (libName: string) => KoffiLib;
  struct: (name: string, fields: Record<string, unknown>) => unknown;
  union: (name: string, fields: Record<string, unknown>) => unknown;
  sizeof: (type: unknown) => number;
}

export interface Win32ForegroundInfo {
  appName: string | null;
  windowTitle: string | null;
}

interface Win32Bindings {
  getClipboardSequenceNumber: () => number;
  getForegroundWindow: () => unknown;
  getWindowTextW: (hwnd: unknown, buf: Buffer, maxCount: number) => number;
  getWindowThreadProcessId: (hwnd: unknown, pidBuf: Buffer) => number;
  openProcess: (desiredAccess: number, inheritHandle: boolean, pid: number) => unknown;
  queryFullProcessImageNameW: (hProcess: unknown, flags: number, exeBuf: Buffer, sizeBuf: Buffer) => boolean;
  closeHandle: (hObject: unknown) => boolean;
  getAsyncKeyState: (vKey: number) => number;
  sendInput: (cInputs: number, pInputs: unknown[], cbSize: number) => number;
  inputSize: number;
}

const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
const INPUT_KEYBOARD = 1;
const KEYEVENTF_KEYUP = 0x0002;

const VK_TAB = 0x09;
const VK_RETURN = 0x0d;
const VK_SHIFT = 0x10;
const VK_CONTROL = 0x11;
const VK_MENU = 0x12;
const VK_V = 0x56;
const VK_LSHIFT = 0xa0;
const VK_RSHIFT = 0xa1;
const VK_LMENU = 0xa4;
const VK_RMENU = 0xa5;

const FRIENDLY_APP_MAP: Record<string, string> = {
  'chrome.exe': 'Chrome',
  'msedge.exe': 'Edge',
  'wechat.exe': '微信',
  'weixin.exe': '微信',
  'feishu.exe': '飞书',
  'lark.exe': '飞书',
  'winword.exe': 'Word',
  'excel.exe': 'Excel',
  'powerpnt.exe': 'PowerPoint',
  'code.exe': 'VS Code',
  'firefox.exe': 'Firefox',
  'brave.exe': 'Brave',
  'arc.exe': 'Arc',
  'obsidian.exe': 'Obsidian',
  'notion.exe': 'Notion',
  'dingtalk.exe': '钉钉',
  'qq.exe': 'QQ',
  'wps.exe': 'WPS',
  'notepad.exe': '记事本',
};

let bindingsCache: Win32Bindings | null | undefined;

function tryLoadKoffi(): KoffiModule | null {
  if (process.platform !== 'win32') return null;
  try {
    const req = typeof require === 'function' ? require : createRequire(import.meta.url);
    const moduleName = 'koffi';
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return req(moduleName) as KoffiModule;
  } catch {
    return null;
  }
}

function getBindings(): Win32Bindings | null {
  if (bindingsCache !== undefined) return bindingsCache;

  const koffi = tryLoadKoffi();
  if (!koffi) {
    bindingsCache = null;
    return null;
  }

  try {
    const mouseInput = koffi.struct('SW_MOUSEINPUT', {
      dx: 'int32',
      dy: 'int32',
      mouseData: 'uint32',
      dwFlags: 'uint32',
      time: 'uint32',
      dwExtraInfo: 'uintptr',
    });
    const keybdInput = koffi.struct('SW_KEYBDINPUT', {
      wVk: 'uint16',
      wScan: 'uint16',
      dwFlags: 'uint32',
      time: 'uint32',
      dwExtraInfo: 'uintptr',
    });
    const hardwareInput = koffi.struct('SW_HARDWAREINPUT', {
      uMsg: 'uint32',
      wParamL: 'uint16',
      wParamH: 'uint16',
    });
    const inputUnion = koffi.union('SW_INPUT_UNION', {
      mi: mouseInput,
      ki: keybdInput,
      hi: hardwareInput,
    });
    const inputStruct = koffi.struct('SW_INPUT', {
      type: 'uint32',
      u: inputUnion,
    });

    const user32 = koffi.load('user32.dll');
    const kernel32 = koffi.load('kernel32.dll');

    const getClipboardSequenceNumber = user32.func(
      'uint32 __stdcall GetClipboardSequenceNumber()',
    ) as () => number;
    const getForegroundWindow = user32.func(
      'void* __stdcall GetForegroundWindow()',
    ) as () => unknown;
    const getWindowTextW = user32.func(
      'int __stdcall GetWindowTextW(void* hWnd, void* lpString, int nMaxCount)',
    ) as (hwnd: unknown, buf: Buffer, maxCount: number) => number;
    const getWindowThreadProcessId = user32.func(
      'uint32 __stdcall GetWindowThreadProcessId(void* hWnd, void* lpdwProcessId)',
    ) as (hwnd: unknown, pidBuf: Buffer) => number;
    const getAsyncKeyState = user32.func(
      'int16 __stdcall GetAsyncKeyState(int vKey)',
    ) as (vKey: number) => number;
    const sendInput = user32.func(
      'uint32 __stdcall SendInput(uint32 cInputs, SW_INPUT* pInputs, int cbSize)',
    ) as (cInputs: number, pInputs: unknown[], cbSize: number) => number;

    const openProcess = kernel32.func(
      'void* __stdcall OpenProcess(uint32 dwDesiredAccess, bool bInheritHandle, uint32 dwProcessId)',
    ) as (desiredAccess: number, inheritHandle: boolean, pid: number) => unknown;
    const queryFullProcessImageNameW = kernel32.func(
      'bool __stdcall QueryFullProcessImageNameW(void* hProcess, uint32 dwFlags, void* lpExeName, void* lpdwSize)',
    ) as (hProcess: unknown, flags: number, exeBuf: Buffer, sizeBuf: Buffer) => boolean;
    const closeHandle = kernel32.func(
      'bool __stdcall CloseHandle(void* hObject)',
    ) as (hObject: unknown) => boolean;

    bindingsCache = {
      getClipboardSequenceNumber,
      getForegroundWindow,
      getWindowTextW,
      getWindowThreadProcessId,
      openProcess,
      queryFullProcessImageNameW,
      closeHandle,
      getAsyncKeyState,
      sendInput,
      inputSize: koffi.sizeof(inputStruct),
    };
    return bindingsCache;
  } catch {
    bindingsCache = null;
    return null;
  }
}

function mapFriendlyProcessName(exePathOrName: string): string | null {
  const base = path.win32.basename(exePathOrName).trim();
  if (!base) return null;
  const mapped = FRIENDLY_APP_MAP[base.toLowerCase()];
  if (mapped) return mapped;
  return base.replace(/\.exe$/i, '') || null;
}

export function isWin32NativeAvailable(): boolean {
  return getBindings() !== null;
}

export function getClipboardSequenceNumber(): number | null {
  const api = getBindings();
  if (!api) return null;
  try {
    const seq = api.getClipboardSequenceNumber();
    return typeof seq === 'number' && Number.isFinite(seq) ? seq : null;
  } catch {
    return null;
  }
}

export function getForegroundWindowInfo(): Win32ForegroundInfo | null {
  const api = getBindings();
  if (!api) return null;

  try {
    const hwnd = api.getForegroundWindow();
    if (!hwnd) return { appName: null, windowTitle: null };

    const titleBuf = Buffer.alloc(1024);
    const titleChars = api.getWindowTextW(hwnd, titleBuf, 512);
    const windowTitle =
      titleChars > 0 ? titleBuf.toString('utf16le', 0, titleChars * 2).trim() || null : null;

    const pidBuf = Buffer.alloc(4);
    api.getWindowThreadProcessId(hwnd, pidBuf);
    const pid = pidBuf.readUInt32LE(0);

    let appName: string | null = null;
    if (pid > 0) {
      const hProc = api.openProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
      if (hProc) {
        try {
          const exeBuf = Buffer.alloc(1024);
          const sizeBuf = Buffer.alloc(4);
          sizeBuf.writeUInt32LE(512, 0);
          if (api.queryFullProcessImageNameW(hProc, 0, exeBuf, sizeBuf)) {
            const exeChars = sizeBuf.readUInt32LE(0);
            if (exeChars > 0) {
              const fullExe = exeBuf.toString('utf16le', 0, exeChars * 2);
              appName = mapFriendlyProcessName(fullExe);
            }
          }
        } finally {
          api.closeHandle(hProc);
        }
      }
    }

    return { appName, windowTitle };
  } catch {
    return null;
  }
}

function makeKeyInput(wVk: number, keyUp = false) {
  return {
    type: INPUT_KEYBOARD,
    u: {
      ki: {
        wVk,
        wScan: 0,
        dwFlags: keyUp ? KEYEVENTF_KEYUP : 0,
        time: 0,
        dwExtraInfo: 0,
      },
    },
  };
}

export function sendInputKeyCombo(key: 'paste' | 'enter' | 'tab'): boolean {
  const api = getBindings();
  if (!api) return false;

  try {
    const events: ReturnType<typeof makeKeyInput>[] = [];

    // Release Alt/Shift if still physically held from global hotkey (e.g. Alt+V / Alt+Shift+V)
    const modifiersToRelease = [VK_MENU, VK_LMENU, VK_RMENU, VK_SHIFT, VK_LSHIFT, VK_RSHIFT];
    for (const vk of modifiersToRelease) {
      if ((api.getAsyncKeyState(vk) & 0x8000) !== 0) {
        events.push(makeKeyInput(vk, true));
      }
    }

    if (key === 'paste') {
      events.push(
        makeKeyInput(VK_CONTROL, false),
        makeKeyInput(VK_V, false),
        makeKeyInput(VK_V, true),
        makeKeyInput(VK_CONTROL, true),
      );
    } else if (key === 'enter') {
      events.push(makeKeyInput(VK_RETURN, false), makeKeyInput(VK_RETURN, true));
    } else {
      events.push(makeKeyInput(VK_TAB, false), makeKeyInput(VK_TAB, true));
    }

    const sent = api.sendInput(events.length, events, api.inputSize);
    return sent > 0;
  } catch {
    return false;
  }
}
