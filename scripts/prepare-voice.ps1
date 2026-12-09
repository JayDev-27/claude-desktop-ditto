$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$Root = Split-Path -Parent $PSScriptRoot
$Dest = Join-Path $Root "src-tauri\voice"
New-Item -ItemType Directory -Force -Path $Dest | Out-Null

$Rev = "4979e04f5dcaccb36057e059bbaed8a2f5288315"
$ModelRev = "5359861c739e955e79d9a303bcbc70fb988958b1"
$Digest = "422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898"
$Arch = $env:PROCESSOR_ARCHITECTURE
if (-not $Arch) { $Arch = "AMD64" }

$WhisperExe = Join-Path $Dest "whisper-cli.exe"
$BuildIdPath = Join-Path $Dest "build-id"
$LicensePath = Join-Path $Dest "LICENSE-whisper.cpp"
$CurrentBuildId = if (Test-Path $BuildIdPath) { (Get-Content $BuildIdPath -Raw).Trim() } else { "" }

if (-not (Test-Path $WhisperExe) -or $CurrentBuildId -ne "$Rev-$Arch" -or -not (Test-Path $LicensePath)) {
    $Tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("ditto-whisper-" + [System.Guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Force -Path $Tmp | Out-Null
    try {
        $SourceDir = Join-Path $Tmp "source"
        $BuildDir = Join-Path $Tmp "build"
        git -c advice.detachedHead=false clone --quiet --depth 1 --branch v1.8.2 https://github.com/ggml-org/whisper.cpp.git $SourceDir
        if ($LASTEXITCODE -ne 0) { throw "Failed to clone whisper.cpp" }

        $Head = (git -C $SourceDir rev-parse HEAD).Trim()
        if ($Head -ne $Rev) { throw "Unexpected whisper.cpp commit: $Head (expected $Rev)" }

        cmake -S $SourceDir -B $BuildDir -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=OFF
        if ($LASTEXITCODE -ne 0) { throw "CMake configure failed" }

        cmake --build $BuildDir --config Release --target whisper-cli -j 4
        if ($LASTEXITCODE -ne 0) { throw "CMake build failed" }

        $BuiltExe = Get-ChildItem -Path $BuildDir -Filter "whisper-cli.exe" -Recurse | Select-Object -First 1
        if (-not $BuiltExe) { throw "whisper-cli.exe not found in build output" }

        Copy-Item $BuiltExe.FullName -Destination $WhisperExe -Force
        Copy-Item (Join-Path $SourceDir "LICENSE") -Destination $LicensePath -Force
        Set-Content -Path $BuildIdPath -Value "$Rev-$Arch" -NoNewline
    }
    finally {
        Remove-Item -Recurse -Force $Tmp -ErrorAction SilentlyContinue
    }
}

$ModelPath = Join-Path $Dest "ggml-base-q5_1.bin"
$NeedsModel = $true
if (Test-Path $ModelPath) {
    $Actual = (Get-FileHash -Path $ModelPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($Actual -eq $Digest) { $NeedsModel = $false }
}

if ($NeedsModel) {
    $PartPath = Join-Path $Dest "model.part"
    $Url = "https://huggingface.co/ggerganov/whisper.cpp/resolve/$ModelRev/ggml-base-q5_1.bin"
    Invoke-WebRequest -Uri $Url -OutFile $PartPath -UseBasicParsing
    $Actual = (Get-FileHash -Path $PartPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($Actual -ne $Digest) {
        Remove-Item -Force $PartPath -ErrorAction SilentlyContinue
        throw "Model checksum mismatch: got $Actual, expected $Digest"
    }
    Move-Item -Path $PartPath -Destination $ModelPath -Force
}
