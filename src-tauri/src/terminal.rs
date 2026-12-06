//! A project terminal controlled by keyboard input in the desktop window.
use crate::workspace::Workspaces;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs::File,
    io::{Read, Write},
    os::{
        fd::{AsRawFd, FromRawFd},
        unix::process::CommandExt,
    },
    process::{Command, Stdio},
    sync::Mutex,
};
use tauri::{ipc::Channel, Manager, State};
#[derive(Default)]
pub struct Terminals(Mutex<HashMap<String, (File, i32)>>);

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
#[tauri::command]
pub fn terminal_input(id: String, data: String, sessions: State<Terminals>) -> Result<(), String> {
    let mut all = sessions.0.lock().unwrap();
    let (fd, _) = all.get_mut(&id).ok_or("Terminal closed.")?;
    fd.write_all(data.as_bytes()).map_err(|e| e.to_string())
}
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
