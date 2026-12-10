# Mechanic face verification models

The biometric endpoint uses CPU inference with OpenCV Zoo YuNet for face
detection and the quantized SFace ONNX model for face embeddings. The model
files and their Apache 2.0 license are included in this directory; no runtime
model downloads are required.

Sources:

- [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet)
- [SFace](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface)

The returned `matchScore` is a normalized cosine-similarity score, not a
calibrated probability of identity.
