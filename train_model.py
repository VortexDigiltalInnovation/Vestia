# Vestia v5.0 - Training script (TF/Keras)
# Addestra un modello di compatibilità pairwise sul dataset esportato.
# Uso: python train_model.py --data vestia_dataset.csv --out model.onnx

import argparse, pandas as pd, numpy as np
import tensorflow as tf

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', required=True)
    ap.add_argument('--out', default='model')
    args = ap.parse_args()

    df = pd.read_csv(args.data)
    X = df[[c for c in df.columns if c.startswith('f')]].values
    y = df['label'].values

    model = tf.keras.Sequential([
        tf.keras.layers.Dense(32, activation='relu', input_shape=(X.shape[1],)),
        tf.keras.layers.Dense(16, activation='relu'),
        tf.keras.layers.Dense(1, activation='sigmoid')
    ])
    model.compile(optimizer='adam', loss='binary_crossentropy', metrics=['accuracy'])
    model.fit(X, y, epochs=20, batch_size=32, validation_split=0.2)

    # export Keras -> SavedModel -> ONNX (richiede tf2onnx)
    model.save(args.out)
    print(f"Modello salvato in {args.out}. Per ONNX: python -m tf2onnx.convert --saved-model {args.out} --output model.onnx")

if __name__ == '__main__':
    main()
