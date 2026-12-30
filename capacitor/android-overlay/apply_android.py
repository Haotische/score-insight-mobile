#!/usr/bin/env python3
"""把安卓外壳装配进 cap add android 生成的工程（CI 中运行）。

- 复制 MainActivity（Material 实底顶栏/底栏）与底栏图标
- 应用图标换桌面原版（icons/icon-512.png）各密度
- 版本与手机版一致 v3.2.6（versionCode 326）
- release 签名从环境变量注入（keystore 不入库）
"""
import os
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]          # 仓库根
CAP = ROOT / "capacitor"
ANDROID = CAP / "android"
OVERLAY = CAP / "android-overlay"
APP = ANDROID / "app"
VERSION_NAME = "3.2.6"
VERSION_CODE = 326


def main():
    if not ANDROID.is_dir():
        sys.exit("android 工程不存在，先 cap add android")

    java_dir = APP / "src/main/java/com/haotische/scoreinsight"
    java_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy(OVERLAY / "MainActivity.java", java_dir / "MainActivity.java")

    drawable = APP / "src/main/res/drawable"
    drawable.mkdir(parents=True, exist_ok=True)
    for f in (OVERLAY / "res/drawable").glob("*.xml"):
        shutil.copy(f, drawable / f.name)

    # 图标：桌面原版各密度（legacy + adaptive foreground）
    from PIL import Image
    src = Image.open(ROOT / "icons/icon-512.png").convert("RGBA")
    densities = {"mdpi": 48, "hdpi": 72, "xhdpi": 96,
                 "xxhdpi": 144, "xxxhdpi": 192}
    for name, size in densities.items():
        folder = APP / f"src/main/res/mipmap-{name}"
        folder.mkdir(parents=True, exist_ok=True)
        src.resize((size, size), Image.LANCZOS).save(folder / "ic_launcher.png")
        src.resize((size, size), Image.LANCZOS).save(
            folder / "ic_launcher_round.png")
        fg = round(size * 108 / 48)
        src.resize((fg, fg), Image.LANCZOS).save(
            folder / "ic_launcher_foreground.png")

    # 应用名
    strings = APP / "src/main/res/values/strings.xml"
    if strings.exists():
        s = strings.read_text()
        s = re.sub(r'(<string name="app_name">)[^<]*(</string>)',
                   r"\g<1>成绩洞察\g<2>", s)
        s = re.sub(r'(<string name="title_activity_main">)[^<]*(</string>)',
                   r"\g<1>成绩洞察\g<2>", s)
        strings.write_text(s)

    # build.gradle：版本 + release 签名（环境变量注入）
    gradle = APP / "build.gradle"
    g = gradle.read_text()
    g = re.sub(r"versionCode \d+", f"versionCode {VERSION_CODE}", g)
    g = re.sub(r'versionName "[^"]*"', f'versionName "{VERSION_NAME}"', g)
    if "signingConfigs" not in g:
        header = """def siKeystorePath = findProperty("siKeystorePath") ?: System.getenv("ANDROID_KEYSTORE_PATH")
def siKeystorePassword = findProperty("siKeystorePassword") ?: System.getenv("ANDROID_KEYSTORE_PASSWORD")
def siKeyAlias = findProperty("siKeyAlias") ?: System.getenv("ANDROID_KEY_ALIAS")
def siKeyPassword = findProperty("siKeyPassword") ?: System.getenv("ANDROID_KEY_PASSWORD")

"""
        signing = """
    signingConfigs {
        release {
            storeFile file(siKeystorePath)
            storePassword siKeystorePassword
            keyAlias siKeyAlias
            keyPassword siKeyPassword
            storeType "PKCS12"
        }
    }
"""
        g = header + g
        g = g.replace("    buildTypes {", signing + "    buildTypes {", 1)
        head, sep, tail = g.partition("    buildTypes {")
        tail = tail.replace("        release {",
                      "        release {\n            signingConfig signingConfigs.release",
                      1)
        g = head + sep + tail
    gradle.write_text(g)
    print("android overlay applied:", VERSION_NAME, VERSION_CODE)


if __name__ == "__main__":
    main()
