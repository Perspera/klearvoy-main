package response

import (
	"net/http"

	"github.com/pocketbase/pocketbase/core"
)

type ErrorDetail struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

type Envelope struct {
	Success bool         `json:"success"`
	Data    any          `json:"data"`
	Error   *ErrorDetail `json:"error"`
}

func OK(e *core.RequestEvent, data any) error {
	return e.JSON(http.StatusOK, Envelope{
		Success: true,
		Data:    data,
		Error:   nil,
	})
}

func Created(e *core.RequestEvent, data any) error {
	return e.JSON(http.StatusCreated, Envelope{
		Success: true,
		Data:    data,
		Error:   nil,
	})
}

func Fail(e *core.RequestEvent, status int, code string, message string) error {
	return e.JSON(status, Envelope{
		Success: false,
		Data:    nil,
		Error: &ErrorDetail{
			Code:    code,
			Message: message,
		},
	})
}
