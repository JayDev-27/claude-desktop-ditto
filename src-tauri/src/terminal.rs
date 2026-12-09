//! A project terminal controlled by keyboard input in the desktop window.
use crate::workspace::Workspaces;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs::File,
    io::{Read, Write},
    sync::Mutex,
};
use tauri::{ipc::Channel, Manager, State};

#[cfg(unix)]
use std::{
    os::{
        fd::{AsRawFd, FromRawFd},
        unix::process::CommandExt,
    },
    process::{Command, Stdio},
};

#[cfg(unix)]
#[derive(Default)]
pub struct Terminals(Mutex<HashMap<String, (File, i32)>>);

#[cfg(target_os = "windows")]
pub struct WinTerminal {
    writer: File,
    hpcon: std::sync::Arc<std::sync::atomic::AtomicIsize>,
    process: isize,
}

#[cfg(target_os = "windows")]
#[derive(Default)]
pub struct Terminals(Mutex<HashMap<String, WinTerminal>>);

#[cfg(unix)]
#[tauri::command]
pub fn start_terminal(
    root: String,
    id: String,
    events: Channel<Value>,
    app: tauri::AppHandle,
    ws: State<Workspaces>,
    sessions: State<Terminals>,
) -> Result<(), String> {
    let dir = ws.root(&root)?;
    let (mut master, mut slave) = (-1, -1);
    let size = libc::winsize {
        ws_row: 24,
        ws_col: 90,
        ws_xpixel: 0,
        ws_ypixel: 0,
    };
    // openpty initializes both descriptors on success. Each File owns its descriptor.
    if unsafe {
        libc::openpty(
            &mut master,
            &mut slave,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            &size as *const _ as *mut _,
        )
    } < 0
    {
        return Err(std::io::Error::last_os_error().to_string());
    }
    let mut reader = unsafe { File::from_raw_fd(master) };
    let tty = unsafe { File::from_raw_fd(slave) };
    // The shell must never inherit the master, or closing the window cannot hang it up.
    for f in [&reader, &tty] {
        if unsafe { libc::fcntl(f.as_raw_fd(), libc::F_SETFD, libc::FD_CLOEXEC) } < 0 {
            return Err(std::io::Error::last_os_error().to_string());
        }
    }
    let mut cmd = Command::new("/bin/zsh");
    cmd.arg("-l")
        .current_dir(dir)
        .env("TERM", "xterm-256color")
        .stdin(Stdio::from(tty.try_clone().map_err(|e| e.to_string())?))
        .stdout(Stdio::from(tty.try_clone().map_err(|e| e.to_string())?))
        .stderr(Stdio::from(tty));
    // Only async-signal-safe syscalls run between fork and exec.
    unsafe {
        cmd.pre_exec(|| {
            if libc::setsid() < 0 || libc::ioctl(0, libc::TIOCSCTTY.into(), 0) < 0 {
                return Err(std::io::Error::last_os_error());
            }
            Ok(())
        });
    }
    let mut child = cmd.spawn().map_err(|e| e.to_string())?;
    let writer = reader.try_clone().map_err(|e| e.to_string())?;
    sessions
        .0
        .lock()
        .unwrap()
        .insert(id.clone(), (writer, child.id() as i32));
    std::thread::spawn(move || {
        let mut buffer = [0u8; 4096];
        while let Ok(n) = reader.read(&mut buffer) {
            if n == 0 || events.send(json!({"bytes":buffer[..n]})).is_err() {
                break;
            }
        }
        app.state::<Terminals>().0.lock().unwrap().remove(&id);
        let status = child.wait().ok().and_then(|s| s.code());
        let _ = events.send(json!({"exit":status}));
    });
    Ok(())
}

#[cfg(unix)]
#[tauri::command]
pub fn terminal_input(id: String, data: String, sessions: State<Terminals>) -> Result<(), String> {
    let mut all = sessions.0.lock().unwrap();
    let (fd, _) = all.get_mut(&id).ok_or("Terminal closed.")?;
    fd.write_all(data.as_bytes()).map_err(|e| e.to_string())
}

#[cfg(unix)]
#[tauri::command]
pub fn terminal_resize(
    id: String,
    cols: u16,
    rows: u16,
    sessions: State<Terminals>,
) -> Result<(), String> {
    let all = sessions.0.lock().unwrap();
    let (fd, _) = all.get(&id).ok_or("Terminal closed.")?;
    let size = libc::winsize {
        ws_row: rows.max(1),
        ws_col: cols.max(1),
        ws_xpixel: 0,
        ws_ypixel: 0,
    };
    if unsafe { libc::ioctl(fd.as_raw_fd(), libc::TIOCSWINSZ, &size) } < 0 {
        return Err(std::io::Error::last_os_error().to_string());
    }
    Ok(())
}

#[cfg(unix)]
#[tauri::command]
pub fn close_terminal(id: String, sessions: State<Terminals>) {
    if let Some((file, pid)) = sessions.0.lock().unwrap().remove(&id) {
        let group = unsafe { libc::tcgetpgrp(file.as_raw_fd()) };
        if group > 1 && group != pid {
            unsafe {
                libc::kill(-group, libc::SIGHUP);
            }
        }
        unsafe {
            libc::kill(-pid, libc::SIGHUP);
        }
    }
}

#[cfg(target_os = "windows")]
mod win_pty {
    use std::ffi::c_void;

    #[repr(C)]
    #[derive(Clone, Copy)]
    pub struct Coord {
        pub x: i16,
        pub y: i16,
    }

    #[repr(C)]
    pub struct StartupInfoW {
        pub cb: u32,
        pub lp_reserved: *mut u16,
        pub lp_desktop: *mut u16,
        pub lp_title: *mut u16,
        pub dw_x: u32,
        pub dw_y: u32,
        pub dw_x_size: u32,
        pub dw_y_size: u32,
        pub dw_x_count_chars: u32,
        pub dw_y_count_chars: u32,
        pub dw_fill_attribute: u32,
        pub dw_flags: u32,
        pub w_show_window: u16,
        pub cb_reserved2: u16,
        pub lp_reserved2: *mut u8,
        pub h_std_input: isize,
        pub h_std_output: isize,
        pub h_std_error: isize,
    }

    #[repr(C)]
    pub struct StartupInfoExW {
        pub startup_info: StartupInfoW,
        pub lp_attribute_list: *mut c_void,
    }

    #[repr(C)]
    pub struct ProcessInformation {
        pub h_process: isize,
        pub h_thread: isize,
        pub dw_process_id: u32,
        pub dw_thread_id: u32,
    }

    pub const PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE: usize = 0x0002_0016;
    pub const EXTENDED_STARTUPINFO_PRESENT: u32 = 0x0008_0000;
    pub const CREATE_UNICODE_ENVIRONMENT: u32 = 0x0000_0400;

    #[link(name = "kernel32")]
    unsafe extern "system" {
        pub fn CreatePipe(
            h_read_pipe: *mut isize,
            h_write_pipe: *mut isize,
            lp_pipe_attributes: *const c_void,
            n_size: u32,
        ) -> i32;
        pub fn CloseHandle(h_object: isize) -> i32;
        pub fn CreatePseudoConsole(
            size: Coord,
            h_input: isize,
            h_output: isize,
            dw_flags: u32,
            ph_pc: *mut isize,
        ) -> i32;
        pub fn ResizePseudoConsole(h_pc: isize, size: Coord) -> i32;
        pub fn ClosePseudoConsole(h_pc: isize);
        pub fn InitializeProcThreadAttributeList(
            lp_attribute_list: *mut c_void,
            dw_attribute_count: u32,
            dw_flags: u32,
            lp_size: *mut usize,
        ) -> i32;
        pub fn UpdateProcThreadAttribute(
            lp_attribute_list: *mut c_void,
            dw_flags: u32,
            attribute: usize,
            lp_value: *const c_void,
            cb_size: usize,
            lp_previous_value: *mut c_void,
            lp_return_size: *mut usize,
        ) -> i32;
        pub fn DeleteProcThreadAttributeList(lp_attribute_list: *mut c_void);
        pub fn CreateProcessW(
            lp_application_name: *const u16,
            lp_command_line: *mut u16,
            lp_process_attributes: *const c_void,
            lp_thread_attributes: *const c_void,
            b_inherit_handles: i32,
            dw_creation_flags: u32,
            lp_environment: *const c_void,
            lp_current_directory: *const u16,
            lp_startup_info: *const StartupInfoExW,
            lp_process_information: *mut ProcessInformation,
        ) -> i32;
        pub fn WaitForSingleObject(h_handle: isize, dw_milliseconds: u32) -> u32;
        pub fn GetExitCodeProcess(h_process: isize, lp_exit_code: *mut u32) -> i32;
        pub fn TerminateProcess(h_process: isize, u_exit_code: u32) -> i32;
    }
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn start_terminal(
    root: String,
    id: String,
    events: Channel<Value>,
    app: tauri::AppHandle,
    ws: State<Workspaces>,
    sessions: State<Terminals>,
) -> Result<(), String> {
    use std::os::windows::{ffi::OsStrExt, io::FromRawHandle};
    use win_pty::*;

    let dir = ws.root(&root)?;
    let (mut pty_in_r, mut pty_in_w) = (0isize, 0isize);
    let (mut pty_out_r, mut pty_out_w) = (0isize, 0isize);
    unsafe {
        if CreatePipe(&mut pty_in_r, &mut pty_in_w, std::ptr::null(), 0) == 0 {
            return Err(std::io::Error::last_os_error().to_string());
        }
        if CreatePipe(&mut pty_out_r, &mut pty_out_w, std::ptr::null(), 0) == 0 {
            let err = std::io::Error::last_os_error().to_string();
            CloseHandle(pty_in_r);
            CloseHandle(pty_in_w);
            return Err(err);
        }
    }
    let mut hpcon = 0isize;
    let hr =
        unsafe { CreatePseudoConsole(Coord { x: 90, y: 24 }, pty_in_r, pty_out_w, 0, &mut hpcon) };
    unsafe {
        CloseHandle(pty_in_r);
        CloseHandle(pty_out_w);
    }
    if hr != 0 {
        unsafe {
            CloseHandle(pty_in_w);
            CloseHandle(pty_out_r);
        }
        return Err(format!("CreatePseudoConsole failed: 0x{hr:08x}"));
    }

    let mut attr_size = 0usize;
    unsafe {
        InitializeProcThreadAttributeList(std::ptr::null_mut(), 1, 0, &mut attr_size);
    }
    let mut attr_buf = vec![0u8; attr_size];
    let attr_list = attr_buf.as_mut_ptr().cast();
    let ok = unsafe { InitializeProcThreadAttributeList(attr_list, 1, 0, &mut attr_size) };
    if ok == 0 {
        unsafe {
            ClosePseudoConsole(hpcon);
            CloseHandle(pty_in_w);
            CloseHandle(pty_out_r);
        }
        return Err(std::io::Error::last_os_error().to_string());
    }
    let ok = unsafe {
        UpdateProcThreadAttribute(
            attr_list,
            0,
            PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE,
            hpcon as *const std::ffi::c_void,
            std::mem::size_of::<isize>(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    };
    if ok == 0 {
        unsafe {
            DeleteProcThreadAttributeList(attr_list);
            ClosePseudoConsole(hpcon);
            CloseHandle(pty_in_w);
            CloseHandle(pty_out_r);
        }
        return Err(std::io::Error::last_os_error().to_string());
    }

    let shell = match crate::harness::executable("pwsh") {
        Ok(p) => format!("\"{}\" -NoLogo", p.display()),
        Err(_) => "powershell.exe -NoLogo".to_string(),
    };
    let mut cmd_w: Vec<u16> = shell.encode_utf16().chain(Some(0)).collect();
    let dir_w: Vec<u16> = dir.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut si: StartupInfoExW = unsafe { std::mem::zeroed() };
    si.startup_info.cb = std::mem::size_of::<StartupInfoExW>() as u32;
    si.lp_attribute_list = attr_list;
    let mut pi: ProcessInformation = unsafe { std::mem::zeroed() };

    let created = unsafe {
        CreateProcessW(
            std::ptr::null(),
            cmd_w.as_mut_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            0,
            EXTENDED_STARTUPINFO_PRESENT | CREATE_UNICODE_ENVIRONMENT,
            std::ptr::null(),
            dir_w.as_ptr(),
            &si,
            &mut pi,
        )
    };
    unsafe {
        DeleteProcThreadAttributeList(attr_list);
    }
    if created == 0 {
        let err = std::io::Error::last_os_error().to_string();
        unsafe {
            ClosePseudoConsole(hpcon);
            CloseHandle(pty_in_w);
            CloseHandle(pty_out_r);
        }
        return Err(err);
    }
    unsafe {
        CloseHandle(pi.h_thread);
    }

    let writer = unsafe { File::from_raw_handle(pty_in_w as *mut _) };
    let mut reader = unsafe { File::from_raw_handle(pty_out_r as *mut _) };
    let proc_handle = pi.h_process;
    let hpcon_shared = std::sync::Arc::new(std::sync::atomic::AtomicIsize::new(hpcon));
    sessions.0.lock().unwrap().insert(
        id.clone(),
        WinTerminal {
            writer,
            hpcon: hpcon_shared.clone(),
            process: proc_handle,
        },
    );

    let reader_events = events.clone();
    let reader_join = std::thread::spawn(move || {
        let mut buffer = [0u8; 4096];
        while let Ok(n) = reader.read(&mut buffer) {
            if n == 0 || reader_events.send(json!({"bytes": buffer[..n]})).is_err() {
                break;
            }
        }
    });

    std::thread::spawn(move || {
        unsafe {
            WaitForSingleObject(proc_handle, 0xFFFF_FFFF);
        }
        let mut code = 0u32;
        let status = if unsafe { GetExitCodeProcess(proc_handle, &mut code) } != 0 {
            Some(code as i32)
        } else {
            None
        };
        {
            let terminals = app.state::<Terminals>();
            let mut all = terminals.0.lock().unwrap();
            let pc = hpcon_shared.swap(0, std::sync::atomic::Ordering::SeqCst);
            if pc != 0 {
                unsafe {
                    ClosePseudoConsole(pc);
                }
            }
            all.remove(&id);
        }
        unsafe {
            CloseHandle(proc_handle);
        }
        let _ = reader_join.join();
        let _ = events.send(json!({"exit": status}));
    });
    Ok(())
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn terminal_input(id: String, data: String, sessions: State<Terminals>) -> Result<(), String> {
    let mut all = sessions.0.lock().unwrap();
    let term = all.get_mut(&id).ok_or("Terminal closed.")?;
    term.writer
        .write_all(data.as_bytes())
        .map_err(|e| e.to_string())
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn terminal_resize(
    id: String,
    cols: u16,
    rows: u16,
    sessions: State<Terminals>,
) -> Result<(), String> {
    let all = sessions.0.lock().unwrap();
    let term = all.get(&id).ok_or("Terminal closed.")?;
    let pc = term.hpcon.load(std::sync::atomic::Ordering::SeqCst);
    if pc == 0 {
        return Err("Terminal closed.".into());
    }
    let hr = unsafe {
        win_pty::ResizePseudoConsole(
            pc,
            win_pty::Coord {
                x: cols.max(1) as i16,
                y: rows.max(1) as i16,
            },
        )
    };
    if hr != 0 {
        return Err(format!("ResizePseudoConsole failed: 0x{hr:08x}"));
    }
    Ok(())
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn close_terminal(id: String, sessions: State<Terminals>) {
    if let Some(term) = sessions.0.lock().unwrap().remove(&id) {
        let pc = term.hpcon.swap(0, std::sync::atomic::Ordering::SeqCst);
        unsafe {
            win_pty::TerminateProcess(term.process, 1);
            if pc != 0 {
                win_pty::ClosePseudoConsole(pc);
            }
        }
    }
}
