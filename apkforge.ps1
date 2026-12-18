[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
node (Join-Path $PSScriptRoot "apkforge.mjs") @args
