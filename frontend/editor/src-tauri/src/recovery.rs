//! Keep the recovery key independent of sign-in credentials and token cleanup.
#[tauri::command]
pub fn recovery_key() -> Result<Option<Vec<u8>>, String> {
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    {
        static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
        let _guard = LOCK.lock().map_err(|_| "Recovery key unavailable")?;
        let entry = keyring::Entry::new("LightPage PDF Recovery", "vault-v1")
            .map_err(|err| err.to_string())?;
        let bytes = match entry.get_secret() {
            Ok(bytes) => bytes,
            Err(keyring::Error::NoEntry) => {
                let secret = rand::random::<[u8; 32]>();
                entry.set_secret(&secret).map_err(|err| err.to_string())?;
                let saved = entry.get_secret().map_err(|err| err.to_string())?;
                if saved != secret {
                    return Err("Recovery key verification failed".into());
                }
                saved
            }
            Err(err) => return Err(err.to_string()),
        };
        if bytes.len() != 32 {
            return Err("Invalid recovery key".into());
        }
        Ok(Some(bytes))
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    Ok(None)
}
