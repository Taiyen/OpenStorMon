package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/md5"
	"encoding/base64"
	"errors"
)

func evpBytesToKey(password, salt []byte, keyLen, ivLen int) (key, iv []byte) {
	var derived []byte
	var prev []byte

	for len(derived) < keyLen+ivLen {
		h := md5.New()
		h.Write(prev)
		h.Write(password)
		h.Write(salt)
		prev = h.Sum(nil)
		derived = append(derived, prev...)
	}

	key = derived[:keyLen]
	iv = derived[keyLen : keyLen+ivLen]
	return
}

func decryptCryptoJS(cipherTextB64, passphrase string) (string, error) {
	data, err := base64.StdEncoding.DecodeString(cipherTextB64)
	if err != nil {
		return "", err
	}

	// OpenSSL salt format
	if string(data[:8]) != "Salted__" {
		return "", errors.New("missing Salted__ prefix")
	}

	salt := data[8:16]
	cipherData := data[16:]

	key, iv := evpBytesToKey([]byte(passphrase), salt, 32, 16)

	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}

	mode := cipher.NewCBCDecrypter(block, iv)
	mode.CryptBlocks(cipherData, cipherData)

	// PKCS7 unpadding
	paddingLen := int(cipherData[len(cipherData)-1])
	plaintext := cipherData[:len(cipherData)-paddingLen]

	return string(plaintext), nil
}
