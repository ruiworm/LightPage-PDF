use crate::utils::add_log;
use tauri::AppHandle;
use serde::{Deserialize, Serialize};
use tauri_plugin_store::StoreExt;

const STORE_FILE: &str = "connection.json";
pub(crate) const UPDATE_MODE_KEY: &str = "update_mode";
pub(crate) const UPDATE_MODE_LOCKED_KEY: &str = "update_mode_locked";
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UpdateMode {
    Prompt,
    Auto,
    Disabled,
}

impl Default for UpdateMode {
    fn default() -> Self {
        UpdateMode::Prompt
    }
}

/// Current update mode plus whether the UI is allowed to change it. Returned
/// by [`get_update_mode`] so the settings page can show a "managed by
/// administrator" hint instead of silently ignoring clicks.
#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateModeInfo {
    pub mode: UpdateMode,
    pub locked: bool,
}
pub(crate) fn read_update_mode(app_handle: &AppHandle) -> UpdateMode {
    read_update_mode_info(app_handle).mode
}

/// Read the configured update mode AND whether it's locked by provisioning.
pub(crate) fn read_update_mode_info(app_handle: &AppHandle) -> UpdateModeInfo {
    match app_handle.store(STORE_FILE) {
        Ok(store) => {
            let mode = store
                .get(UPDATE_MODE_KEY)
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let locked = store
                .get(UPDATE_MODE_LOCKED_KEY)
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            UpdateModeInfo { mode, locked }
        }
        Err(_) => UpdateModeInfo {
            mode: UpdateMode::default(),
            locked: false,
        },
    }
}

#[tauri::command]
pub async fn get_update_mode(app_handle: AppHandle) -> Result<UpdateModeInfo, String> {
    Ok(read_update_mode_info(&app_handle))
}

/// Update the stored update mode from the UI.
///
/// Refuses to overwrite a provisioned (locked) value so an MDM-managed
/// deployment can't be subverted by a user clicking in Settings.
#[tauri::command]
pub async fn set_update_mode(
    app_handle: AppHandle,
    mode: UpdateMode,
) -> Result<(), String> {
    let store = app_handle
        .store(STORE_FILE)
        .map_err(|e| format!("Failed to access store: {}", e))?;

    let locked = store
        .get(UPDATE_MODE_LOCKED_KEY)
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    if locked {
        add_log(format!(
            "⚠️ set_update_mode({:?}) rejected — mode is locked by provisioning",
            mode
        ));
        return Err("Update mode is locked by your administrator".to_string());
    }

    store.set(
        UPDATE_MODE_KEY,
        serde_json::to_value(&mode)
            .map_err(|e| format!("Failed to serialize update mode: {}", e))?,
    );
    store
        .save()
        .map_err(|e| format!("Failed to save store: {}", e))?;
    add_log(format!("⚙️ User set update mode to {:?}", mode));
    Ok(())
}
