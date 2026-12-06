"use strict";

const fs = require("fs");
const path = require("path");

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const FLOAT = 5126;
const ANIMATION_DURATION = 0.85;

const sourcePath = path.resolve(
    __dirname,
    "../assets/models/car-concept.glb",
);
const outputPath = path.resolve(
    __dirname,
    "../assets/models/car-concept-interactive.glb",
);

function readGlb(filePath) {
    const glb = fs.readFileSync(filePath);

    if (glb.readUInt32LE(0) !== GLB_MAGIC || glb.readUInt32LE(4) !== 2) {
        throw new Error("glTF 2.0 GLB 파일이 아닙니다.");
    }

    let jsonChunk = null;
    let binaryChunk = null;
    let offset = 12;

    while (offset < glb.length) {
        const chunkLength = glb.readUInt32LE(offset);
        const chunkType = glb.readUInt32LE(offset + 4);
        const chunkData = glb.subarray(offset + 8, offset + 8 + chunkLength);

        if (chunkType === JSON_CHUNK) jsonChunk = chunkData;
        if (chunkType === BIN_CHUNK) binaryChunk = chunkData;
        offset += 8 + chunkLength;
    }

    if (!jsonChunk || !binaryChunk) {
        throw new Error("GLB의 JSON 또는 BIN 청크를 찾지 못했습니다.");
    }

    const json = JSON.parse(
        jsonChunk.toString("utf8").replace(/\0+$/u, "").trimEnd(),
    );
    const declaredBinaryLength = json.buffers?.[0]?.byteLength;

    if (!Number.isInteger(declaredBinaryLength)) {
        throw new Error("GLB 버퍼 길이 정보가 올바르지 않습니다.");
    }

    return {
        json,
        binary: Buffer.from(binaryChunk.subarray(0, declaredBinaryLength)),
    };
}

function multiplyQuaternion(left, right) {
    const [lx, ly, lz, lw] = left;
    const [rx, ry, rz, rw] = right;

    return [
        lw * rx + lx * rw + ly * rz - lz * ry,
        lw * ry - lx * rz + ly * rw + lz * rx,
        lw * rz + lx * ry - ly * rx + lz * rw,
        lw * rw - lx * rx - ly * ry - lz * rz,
    ];
}

function axisAngleQuaternion(axis, degrees) {
    const radians = (degrees * Math.PI) / 180;
    const sine = Math.sin(radians / 2);
    const cosine = Math.cos(radians / 2);

    return [
        axis[0] * sine,
        axis[1] * sine,
        axis[2] * sine,
        cosine,
    ];
}

function normalizeQuaternion(quaternion) {
    const length = Math.hypot(...quaternion);
    return quaternion.map((value) => value / length);
}

function padBuffer(buffer, alignment, fill = 0) {
    const paddingLength = (alignment - (buffer.length % alignment)) % alignment;
    return paddingLength
        ? Buffer.concat([buffer, Buffer.alloc(paddingLength, fill)])
        : buffer;
}

function createInteractiveGlb() {
    const { json, binary: originalBinary } = readGlb(sourcePath);
    let binary = originalBinary;

    json.bufferViews ||= [];
    json.accessors ||= [];
    json.animations = [];

    function appendFloatData(values) {
        binary = padBuffer(binary, 4);
        const byteOffset = binary.length;
        const data = Buffer.alloc(values.length * 4);

        values.forEach((value, index) => {
            data.writeFloatLE(value, index * 4);
        });

        binary = Buffer.concat([binary, data]);
        const bufferView = json.bufferViews.push({
            buffer: 0,
            byteOffset,
            byteLength: data.length,
        }) - 1;

        return bufferView;
    }

    function addAccessor(values, type, min, max) {
        const accessor = {
            bufferView: appendFloatData(values),
            componentType: FLOAT,
            count: values.length / (type === "VEC4" ? 4 : 1),
            type,
        };

        if (min) accessor.min = min;
        if (max) accessor.max = max;
        return json.accessors.push(accessor) - 1;
    }

    const timeAccessor = addAccessor(
        [0, ANIMATION_DURATION],
        "SCALAR",
        [0],
        [ANIMATION_DURATION],
    );

    const animationDefinitions = [
        {
            name: "DoorLeft",
            nodeName: "BodyDoorLColor1",
            axis: [0, 0, 1],
            degrees: -55,
        },
        {
            name: "DoorRight",
            nodeName: "BodyDoorRColor1",
            axis: [0, 0, 1],
            degrees: 55,
        },
        {
            name: "RearHatch",
            nodeName: "BodyRearPanelsColor1",
            axis: [1, 0, 0],
            degrees: -50,
        },
    ];

    animationDefinitions.forEach((definition) => {
        const nodeIndex = json.nodes.findIndex(
            (node) => node.name === definition.nodeName,
        );

        if (nodeIndex < 0) {
            throw new Error(`${definition.nodeName} 노드를 찾지 못했습니다.`);
        }

        const closedRotation = normalizeQuaternion(
            json.nodes[nodeIndex].rotation || [0, 0, 0, 1],
        );
        const openRotation = normalizeQuaternion(
            multiplyQuaternion(
                closedRotation,
                axisAngleQuaternion(definition.axis, definition.degrees),
            ),
        );
        const rotationAccessor = addAccessor(
            [...closedRotation, ...openRotation],
            "VEC4",
        );

        json.animations.push({
            name: definition.name,
            samplers: [
                {
                    input: timeAccessor,
                    output: rotationAccessor,
                    interpolation: "LINEAR",
                },
            ],
            channels: [
                {
                    sampler: 0,
                    target: {
                        node: nodeIndex,
                        path: "rotation",
                    },
                },
            ],
        });
    });

    json.asset.extras = {
        ...(json.asset.extras || {}),
        interactiveControls: {
            generatedBy: "IVI-System/tools/build-interactive-car.js",
            animationDuration: ANIMATION_DURATION,
            animations: animationDefinitions.map(({ name, nodeName }) => ({
                name,
                nodeName,
            })),
        },
    };
    json.buffers[0].byteLength = binary.length;

    let jsonData = Buffer.from(JSON.stringify(json), "utf8");
    jsonData = padBuffer(jsonData, 4, 0x20);
    binary = padBuffer(binary, 4);

    const totalLength = 12 + 8 + jsonData.length + 8 + binary.length;
    const output = Buffer.alloc(totalLength);
    let offset = 0;

    output.writeUInt32LE(GLB_MAGIC, offset);
    output.writeUInt32LE(2, offset + 4);
    output.writeUInt32LE(totalLength, offset + 8);
    offset += 12;

    output.writeUInt32LE(jsonData.length, offset);
    output.writeUInt32LE(JSON_CHUNK, offset + 4);
    jsonData.copy(output, offset + 8);
    offset += 8 + jsonData.length;

    output.writeUInt32LE(binary.length, offset);
    output.writeUInt32LE(BIN_CHUNK, offset + 4);
    binary.copy(output, offset + 8);

    fs.writeFileSync(outputPath, output);
    console.log(
        `Created ${path.relative(process.cwd(), outputPath)} (${output.length} bytes)`,
    );
}

createInteractiveGlb();
