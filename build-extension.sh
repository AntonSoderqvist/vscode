#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# Package a local extension folder into <name>.vsix (no vsce needed), then install it:
#   sh build-extension.sh mini-harpoon
#   code --install-extension mini-harpoon/mini-harpoon.vsix --force
set -e
cd "$(dirname "$0")/${1:?usage: build-extension.sh <extension-dir>}"
name=$(node -p 'require("./package.json").name')
publisher=$(node -p 'require("./package.json").publisher')
version=$(node -p 'require("./package.json").version')
displayName=$(node -p 'require("./package.json").displayName')
description=$(node -p 'require("./package.json").description')
out="$PWD/$name.vsix"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

mkdir "$tmp/extension"
cp package.json extension.js "$tmp/extension/"
[ -f ../LICENSE.md ] && cp ../LICENSE.md "$tmp/extension/"

cat > "$tmp/[Content_Types].xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
	<Default Extension=".json" ContentType="application/json"/>
	<Default Extension=".js" ContentType="application/javascript"/>
	<Default Extension=".md" ContentType="text/markdown"/>
	<Default Extension=".vsixmanifest" ContentType="text/xml"/>
</Types>
EOF

cat > "$tmp/extension.vsixmanifest" <<EOF
<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
	<Metadata>
		<Identity Language="en-US" Id="$name" Version="$version" Publisher="$publisher"/>
		<DisplayName>$displayName</DisplayName>
		<Description xml:space="preserve">$description</Description>
		<Properties>
			<Property Id="Microsoft.VisualStudio.Code.Engine" Value="^1.80.0"/>
		</Properties>
	</Metadata>
	<Installation>
		<InstallationTarget Id="Microsoft.VisualStudio.Code"/>
	</Installation>
	<Dependencies/>
	<Assets>
		<Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/>
	</Assets>
</PackageManifest>
EOF

rm -f "$out"
(cd "$tmp" && "$SYSTEMROOT/System32/tar.exe" --format=zip -cf "$(cygpath -w "$out")" "[Content_Types].xml" extension.vsixmanifest extension)
echo "Built $out"
