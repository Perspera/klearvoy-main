package com.klearvoy.dto.request;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class ContactReplyRequest {
    
    private String adminReply;
    
    private String status;
}
